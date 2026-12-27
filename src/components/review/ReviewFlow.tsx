'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Check, Copy, Loader2, PenLine, Pencil, RefreshCw, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Chip, Textarea } from '@/components/ui/Field'
import { GoogleGlyph } from '@/components/ui/GoogleGlyph'
import { StarPicker } from '@/components/ui/Stars'
import { useCopy } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import {
  DEFAULT_WRITER,
  LANGUAGES,
  LENGTHS,
  MOODS,
  type MoodId,
  type ReviewLanguage,
  type ReviewLength,
} from '@/lib/review-writer'
import type { PublicScanContext } from '@/services/scan-context'
import type { Destination, ReviewEventKind } from '@/services/types'
import { wantsCaption } from '@/services/review-destination'
import {
  approveDraft,
  completeSession,
  recordDestinationClick,
  saveDraft,
  submitFeedback,
} from '@/app-actions/feedback'

/**
 * The customer journey, and it forks on the rating.
 *
 *   4–5★   rate → what stood out → AI draft → approve → share
 *   1–3★   rate → what went wrong → thank you.  Nothing else.
 *
 * The fork is the product, not a nicety. Sending an unhappy customer to Google
 * is asking them to publish the complaint they just made in private, and no
 * business wants a one-star review it solicited. Below four stars the draft is
 * never requested, the share step does not exist, and the feedback goes to the
 * team instead — which is the thing that can actually be acted on.
 *
 * Nothing here suppresses a bad review: a customer who wants to post one can,
 * on the platform, as they always could. It is the *prompting* that stops.
 *
 * What keeps that on the right side of the rules is the thank-you screen.
 * Routing only happy customers to the review platforms is "review gating",
 * prohibited by Google's review policies and by the FTC's consumer-review rule
 * (16 CFR Part 465), which covers selectively soliciting positive reviews. So
 * the private branch still ends by offering the very same public links, neutrally
 * and after the feedback is saved: every customer is invited to review, and
 * nobody is handed a drafted complaint or nudged either way. Remove that offer
 * and this flow is gating again — e2e/smoke.spec.ts holds it in place.
 *
 * Above four stars the draft is assistance, not authorship: it restates what
 * the customer wrote, they can edit every word, and nothing is published until
 * they choose a destination themselves. The business decides (Settings → Review
 * writer) whether the customer writes it themselves, gets an AI draft, or
 * chooses; an AI draft can be rewritten in any mood the business allows, and a
 * mood changes only the voice, never the content.
 */

export type FlowStep = 'rate' | 'detail' | 'draft' | 'share' | 'done'

/** Below this, the journey stays private. */
const PUBLIC_THRESHOLD = 4

const POSITIVE_CHIPS = ['Food', 'Coffee', 'Service', 'Ambience', 'Staff', 'Cleanliness', 'Value']
const IMPROVE_CHIPS = ['Waiting time', 'Price', 'Quality', 'Packaging', 'Service', 'Cleanliness']

const STEP_ORDER: FlowStep[] = ['rate', 'detail', 'draft', 'share', 'done']
const PRIVATE_STEP_ORDER: FlowStep[] = ['rate', 'detail', 'done']

export function ReviewFlow({
  context,
  publicId,
  sessionId = null,
  initialStep = 'rate',
  initialRating = 0,
  compact = false,
}: {
  context: PublicScanContext
  /**
   * The scanned code. Its presence is what turns persistence on: the landing
   * page renders this same flow as a mockup and passes nothing, so no row is
   * written for a visitor playing with the demo.
   */
  publicId?: string
  sessionId?: string | null
  initialStep?: FlowStep
  initialRating?: number
  compact?: boolean
}) {
  const [step, setStep] = useState<FlowStep>(initialStep)
  const [rating, setRating] = useState(initialRating)
  const [tags, setTags] = useState<string[]>([])
  const [comment, setComment] = useState('')
  const [draft, setDraft] = useState('')
  const [drafting, setDrafting] = useState(false)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [editing, setEditing] = useState(false)
  const [chosen, setChosen] = useState<Destination | null>(null)
  const [caption, setCaption] = useState('')
  const [captioning, setCaptioning] = useState(false)
  const [editingCaption, setEditingCaption] = useState(false)
  const writer = context.writer ?? DEFAULT_WRITER
  const [manual, setManual] = useState(false)
  const [mood, setMood] = useState<MoodId>(writer.defaultMood)
  const [length, setLength] = useState<ReviewLength>(writer.defaultLength)
  const [language, setLanguage] = useState<ReviewLanguage>(writer.languages[0] ?? 'en')
  // Without a model the offline writer is deterministic: the same mood gives
  // the same words, so "Rewrite" moves on to the next mood instead.
  const [offline, setOffline] = useState(false)
  const allowedMoods = MOODS.filter((m) => writer.moods.includes(m.id))
  const nextMood = () => {
    const at = allowedMoods.findIndex((m) => m.id === mood)
    return allowedMoods[(at + 1) % allowedMoods.length]?.id ?? mood
  }
  const { copied, copy } = useCopy()

  // Ids the journey accumulates. Refs rather than state: nothing renders from
  // them, and a re-render must never lose the link between the steps.
  const feedbackId = useRef<string | null>(null)
  const draftId = useRef<string | null>(null)

  const positive = rating >= PUBLIC_THRESHOLD
  const chips = positive ? POSITIVE_CHIPS : IMPROVE_CHIPS
  // The private branch is two steps shorter, and a progress bar that claims
  // otherwise is telling the customer there is more to do than there is.
  const order = positive ? STEP_ORDER : PRIVATE_STEP_ORDER
  const progress = ((Math.max(order.indexOf(step), 0) + 1) / order.length) * 100

  const toggleTag = (tag: string) =>
    setTags((current) => (current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag]))

  /**
   * 1–3★. The feedback is recorded and the journey ends there.
   *
   * No model call, no draft row, no share step — and the write is awaited
   * rather than fired off, because "thank you" must not appear before the
   * thing being thanked for has actually been saved.
   */
  const sendPrivateFeedback = async () => {
    setSending(true)
    setStep('done')

    if (publicId && !feedbackId.current) {
      const saved = await submitFeedback(publicId, { rating, tags, comment, sessionId }).catch(() => ({
        feedbackId: null,
      }))
      feedbackId.current = saved.feedbackId ?? null
    }
    if (publicId) await completeSession(publicId, sessionId).catch(() => {})
    setSending(false)
  }

  /** Records the feedback once, whichever way the review is then written. */
  const recordFeedback = () =>
    publicId && !feedbackId.current
      ? submitFeedback(publicId, { rating, tags, comment, sessionId }).catch(() => ({
          feedbackId: null,
        }))
      : Promise.resolve({ feedbackId: feedbackId.current })

  /** The customer writes it themselves: their words, no model call. */
  const writeMyself = async () => {
    setManual(true)
    setDraft(comment)
    setDraftError(null)
    setEditing(true)
    setStep('draft')

    const resolved = await recordFeedback()
    feedbackId.current = resolved.feedbackId ?? feedbackId.current
    if (publicId && feedbackId.current && !draftId.current) {
      const saved = await saveDraft(publicId, {
        feedbackId: feedbackId.current,
        draftText: comment,
        model: null,
      }).catch(() => ({ draftId: null }))
      draftId.current = saved.draftId ?? draftId.current
    }
  }

  const requestDraft = async (
    style: { mood?: MoodId; length?: ReviewLength; language?: ReviewLanguage } = {},
  ) => {
    const chosenMood = style.mood ?? mood
    const chosenLength = style.length ?? length
    const chosenLanguage = style.language ?? language
    setMood(chosenMood)
    setLength(chosenLength)
    setLanguage(chosenLanguage)
    setManual(false)
    setEditing(false)
    setDrafting(true)
    setDraftError(null)
    setStep('draft')

    // The feedback write and the model call overlap: the customer waits for the
    // slower of the two rather than for both in turn. The feedback is what
    // actually matters, so it is started first and never blocks on the draft.
    const feedbackWrite = recordFeedback()

    let text = comment
    let model: string | null = null

    try {
      const response = await fetch('/api/ai/review', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          comment,
          rating,
          tags,
          businessName: context.organizationName,
          outletName: context.outletName,
          productName: context.productName,
          publicId,
          sessionId: sessionId ?? undefined,
          tone: chosenMood,
          length: chosenLength,
          language: chosenLanguage,
        }),
      })
      if (!response.ok) throw new Error(`Draft failed (${response.status})`)
      const data = (await response.json()) as { text: string; model?: string }
      text = data.text
      model = data.model ?? null
      setOffline(!data.model)
      setDraft(text)
    } catch {
      // the customer's own words are always a valid review; never block on the model
      setDraft(comment)
      setDraftError('We could not polish that just now, so here are your own words.')
    } finally {
      setDrafting(false)
    }

    const resolved = await feedbackWrite
    feedbackId.current = resolved.feedbackId ?? feedbackId.current

    if (publicId && feedbackId.current) {
      // A rewrite stores a second draft, so the business can see the model was
      // asked twice rather than only what the customer settled on.
      const saved = await saveDraft(publicId, {
        feedbackId: feedbackId.current,
        draftText: text,
        model,
      }).catch(() => ({ draftId: null }))
      draftId.current = saved.draftId ?? draftId.current
    }
  }

  /** The customer accepted the wording, edited or not. */
  const acceptDraft = () => {
    if (publicId && draftId.current) {
      void approveDraft(publicId, { draftId: draftId.current, finalText: draft }).catch(() => {})
    }
    setStep('share')
  }

  /** What this destination should carry: a caption for Instagram, else the review. */
  const textFor = (destination: Destination) =>
    wantsCaption(destination.kind) && caption.trim() ? caption : draft

  const record = (destination: Destination, event: ReviewEventKind) => {
    if (!publicId) return
    void recordDestinationClick(publicId, {
      feedbackId: feedbackId.current,
      draftId: draftId.current,
      sessionId,
      kind: destination.kind,
      url: destination.url,
      event,
    }).catch(() => {})
  }

  /**
   * Share through the device.
   *
   * Where the browser has the Web Share API the text goes into the phone's own
   * sheet, which is one tap and lands in whichever app the customer picks.
   * Everywhere else, copying and opening the platform is the same job done by
   * hand. A cancelled share sheet is not an error and is not recorded: the
   * customer decided not to, which is a perfectly good answer.
   */
  const shareReview = async (destination: Destination) => {
    const text = textFor(destination)
    setChosen(destination)

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ text, url: destination.url })
        record(destination, 'shared')
        setStep('done')
        return
      } catch {
        // dismissed, or the sheet refused the payload — fall through to copying
      }
    }

    await copy(text)
    record(destination, 'copied')
    openDestination(destination, false)
  }

  /** Copy the text and send them to the platform to paste it. */
  const copyAndOpen = async (destination: Destination) => {
    setChosen(destination)
    await copy(textFor(destination))
    record(destination, 'copied')
    openDestination(destination, false)
  }

  const openDestination = (destination: Destination, alsoRecord = true) => {
    setChosen(destination)
    if (alsoRecord) record(destination, 'opened')
    setStep('done')
    window.open(destination.url, '_blank', 'noopener,noreferrer')
  }

  /**
   * 1–3★, after the thank-you: the same public links, offered without a draft.
   * Opening one records the click and leaves the thank-you in place — there is
   * no copied text to tell them to paste.
   */
  const openPublicly = (destination: Destination) => {
    record(destination, 'opened')
    window.open(destination.url, '_blank', 'noopener,noreferrer')
  }

  /** A short version for Instagram, from the same feedback — never a new claim. */
  const requestCaption = async () => {
    setCaptioning(true)
    try {
      const response = await fetch('/api/ai/review', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          comment,
          rating,
          tags,
          businessName: context.organizationName,
          outletName: context.outletName,
          productName: context.productName,
          publicId,
          sessionId: sessionId ?? undefined,
          format: 'caption',
        }),
      })
      if (!response.ok) throw new Error(String(response.status))
      const data = (await response.json()) as { text: string }
      setCaption(data.text)
    } catch {
      // the customer's own first line is always a valid caption
      setCaption(comment.split(/(?<=[.!?])\s+/)[0] ?? comment)
    } finally {
      setCaptioning(false)
    }
  }

  /** Keeping it private is a complete journey too, and is recorded as one. */
  const keepPrivate = () => {
    setStep('done')
    if (publicId) void completeSession(publicId, sessionId).catch(() => {})
  }

  const heading = compact ? 'text-[17px]' : 'text-xl'

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col bg-surface', compact && 'text-[13px]')}>
      <div className="h-1 w-full bg-raised">
        <motion.div
          className="h-full rounded-r-full bg-accent"
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.4 }}
        />
      </div>

      <header className="flex items-center justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <p
            className={cn(
              'truncate font-semibold tracking-tight text-ink',
              compact ? 'text-[15px]' : 'text-lg',
            )}
          >
            {context.organizationName}
          </p>
          <p className="truncate text-[12px] text-muted">
            {context.outletName}
            {context.placement ? ` · ${context.placement}` : ''}
          </p>
        </div>
        <Link
          href="/privacy"
          target="_blank"
          rel="noopener"
          title="How ReviewDot handles your feedback"
          className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-faint hover:text-ink"
        >
          ReviewDot
        </Link>
      </header>

      <div className="thin-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-5 pt-4">
        <AnimatePresence mode="wait">
          {step === 'rate' ? (
            <Panel key="rate">
              {context.productName ? (
                <div className="mx-auto grid w-full max-w-[200px] place-items-center rounded-3xl bg-gradient-to-br from-brand-50 to-raised py-6 text-[44px]">
                  <span aria-hidden>{context.productEmoji ?? '⭐'}</span>
                </div>
              ) : null}
              <h1 className={cn('mt-5 text-center font-semibold tracking-tight text-ink', heading)}>
                How was your experience?
              </h1>
              <p className="mt-1.5 text-center text-[12px] text-muted">
                {context.productName ? `${context.productName} · ` : ''}Takes about twenty seconds.
              </p>
              <div className={compact ? 'mt-4' : 'mt-6'}>
                <StarPicker value={rating} onChange={setRating} size={compact ? 30 : 40} />
              </div>
              <div className="mt-auto pt-6">
                <Button className="w-full" disabled={!rating} onClick={() => setStep('detail')}>
                  Next <ArrowRight size={16} />
                </Button>
              </div>
            </Panel>
          ) : null}

          {step === 'detail' ? (
            <Panel key="detail">
              <h1 className={cn('font-semibold tracking-tight text-ink', heading)}>
                {positive ? 'What did you enjoy?' : 'What could be better?'}
              </h1>
              <p className="mt-1.5 text-[12px] text-muted">
                {positive
                  ? 'Tap anything that applies. Optional.'
                  : 'Tell the team directly — this stays private.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {chips.map((chip) => (
                  <Chip key={chip} selected={tags.includes(chip)} onClick={() => toggleTag(chip)}>
                    {chip}
                  </Chip>
                ))}
              </div>
              <label className="mt-5 block">
                <span className="mb-1.5 block text-[13px] font-medium text-ink-soft">
                  Tell us about your experience
                </span>
                <Textarea
                  rows={compact ? 3 : 4}
                  placeholder="Tell us what you liked or what we could improve..."
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                />
              </label>
              <div className="mt-auto pt-6">
                {positive ? (
                  <>
                    {writer.mode !== 'manual' ? (
                      <Button className="w-full" disabled={!comment.trim()} onClick={() => requestDraft()}>
                        <Sparkles size={16} />{' '}
                        {writer.mode === 'choice' ? 'Write it with AI' : 'Create My Review'}
                      </Button>
                    ) : null}
                    {writer.mode !== 'ai' ? (
                      <Button
                        className="mt-2 w-full"
                        variant={writer.mode === 'manual' ? 'primary' : 'secondary'}
                        disabled={!comment.trim()}
                        onClick={writeMyself}
                      >
                        <PenLine size={16} />{' '}
                        {writer.mode === 'manual' ? 'Write My Review' : 'I’ll write it myself'}
                      </Button>
                    ) : null}
                    <p className="mt-2.5 text-center text-[11px] text-faint">
                      {writer.mode === 'manual'
                        ? 'Your words, as you wrote them. Edit anything before it is shared.'
                        : 'AI only rewords what you told us, in the mood you pick. You can edit every word.'}
                    </p>
                  </>
                ) : (
                  <>
                    <Button
                      className="w-full"
                      disabled={!comment.trim() || sending}
                      onClick={sendPrivateFeedback}
                    >
                      {sending ? 'Sending…' : 'Send feedback'} <ArrowRight size={16} />
                    </Button>
                    <p className="mt-2.5 text-center text-[11px] text-faint">
                      This goes straight to the {context.outletName} team. Nothing is posted publicly.
                    </p>
                  </>
                )}
              </div>
            </Panel>
          ) : null}

          {step === 'draft' ? (
            <Panel key="draft">
              <div className="flex items-center gap-2">
                {manual ? (
                  <PenLine size={15} className="text-accent" />
                ) : (
                  <Sparkles size={15} className="text-accent" />
                )}
                <h1 className={cn('font-semibold tracking-tight text-ink', heading)}>
                  {manual ? 'Write your review' : 'Your review'}
                </h1>
              </div>
              <p className="mt-1.5 text-[12px] text-muted">
                {manual
                  ? 'Polish it however you like — it is your review.'
                  : 'Written from what you told us. Pick a mood to rewrite it, or edit anything.'}
              </p>

              {!manual && writer.mode !== 'manual' ? (
                <div className="mt-4 space-y-2.5" aria-label="Review style">
                  <p className="text-[11px] font-medium text-faint">
                    Mood · {allowedMoods.length} styles{allowedMoods.length > 4 ? ', swipe for more →' : ''}
                  </p>
                  <div
                    className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1"
                    role="group"
                    aria-label="Mood"
                  >
                    {allowedMoods.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={mood === m.id}
                        disabled={drafting}
                        onClick={() => requestDraft({ mood: m.id })}
                        className={cn(
                          'shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors disabled:opacity-60',
                          mood === m.id
                            ? 'border-accent bg-accent text-on-accent'
                            : 'border-line bg-surface text-ink-soft hover:border-line-strong',
                        )}
                      >
                        {m.emoji} {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div
                      className="flex rounded-full border border-line p-0.5"
                      role="group"
                      aria-label="Length"
                    >
                      {LENGTHS.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          aria-pressed={length === l.id}
                          disabled={drafting}
                          onClick={() => requestDraft({ length: l.id })}
                          className={cn(
                            'rounded-full px-2.5 py-1 text-[11px] font-medium disabled:opacity-60',
                            length === l.id ? 'bg-ink text-surface' : 'text-muted',
                          )}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                    {writer.languages.length > 1 ? (
                      <div
                        className="flex rounded-full border border-line p-0.5"
                        role="group"
                        aria-label="Language"
                      >
                        {LANGUAGES.filter((l) => writer.languages.includes(l.id)).map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            aria-pressed={language === l.id}
                            disabled={drafting}
                            onClick={() => requestDraft({ language: l.id })}
                            className={cn(
                              'rounded-full px-2.5 py-1 text-[11px] font-medium disabled:opacity-60',
                              language === l.id ? 'bg-ink text-surface' : 'text-muted',
                            )}
                          >
                            {l.label}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {drafting ? (
                <div className="mt-5 space-y-2.5 rounded-2xl border border-line bg-raised p-4">
                  <span className="flex items-center gap-2 text-[13px] text-muted">
                    <Loader2 size={14} className="animate-spin" /> Writing your review…
                  </span>
                  <span className="block h-3 w-full animate-pulse rounded-full bg-line" />
                  <span className="block h-3 w-4/5 animate-pulse rounded-full bg-line" />
                  <span className="block h-3 w-3/5 animate-pulse rounded-full bg-line" />
                </div>
              ) : editing ? (
                <Textarea
                  className="mt-5"
                  rows={compact ? 5 : 7}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  aria-label="Edit your review"
                />
              ) : (
                <blockquote className="mt-5 rounded-2xl border border-line bg-raised p-4 text-[14px] leading-relaxed text-ink-soft">
                  {draft}
                </blockquote>
              )}

              {draftError ? <p className="mt-2 text-[11px] text-warn">{draftError}</p> : null}

              {!drafting ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditing((value) => !value)}>
                    <Pencil size={14} /> {editing ? 'Done editing' : 'Edit review'}
                  </Button>
                  {manual ? (
                    writer.mode === 'choice' ? (
                      <Button size="sm" variant="ghost" onClick={() => requestDraft()}>
                        <Sparkles size={14} /> Write it with AI instead
                      </Button>
                    ) : null
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => requestDraft(offline ? { mood: nextMood() } : {})}
                      >
                        <RefreshCw size={14} /> Rewrite
                      </Button>
                      {writer.mode === 'choice' ? (
                        <Button size="sm" variant="ghost" onClick={writeMyself}>
                          <PenLine size={14} /> Write it myself
                        </Button>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}

              <div className="mt-auto pt-6">
                <Button className="w-full" disabled={drafting || !draft.trim()} onClick={acceptDraft}>
                  Use This Review <ArrowRight size={16} />
                </Button>
              </div>
            </Panel>
          ) : null}

          {step === 'share' ? (
            <Panel key="share">
              <h1 className={cn('font-semibold tracking-tight text-ink', heading)}>
                {context.destinations.length ? 'Where would you like to post it?' : 'Your review is ready'}
              </h1>
              <p className="mt-1.5 text-[12px] text-muted">
                {context.destinations.length
                  ? 'One tap copies your review and opens the page — just paste it and tap Post. Keeping it private is fine too: your feedback already reached the team.'
                  : `Your feedback has reached the ${context.outletName} team. Copy your review if you’d like to post it yourself.`}
              </p>

              <div className="mt-5 space-y-3">
                {[...context.destinations]
                  .sort((a, b) => Number(b.kind === 'google') - Number(a.kind === 'google'))
                  .map((destination) => {
                    const isCaption = wantsCaption(destination.kind)
                    return (
                      <div key={destination.kind} className="rounded-2xl border border-line bg-raised p-3">
                        <div className="flex items-center gap-2">
                          {destination.kind === 'google' ? <GoogleGlyph size={15} /> : null}
                          <span className="flex-1 text-[13.5px] font-medium text-ink">
                            {destination.label}
                          </span>
                        </div>

                        {isCaption ? (
                          <div className="mt-2.5">
                            {caption ? (
                              editingCaption ? (
                                <Textarea
                                  rows={3}
                                  value={caption}
                                  onChange={(event) => setCaption(event.target.value)}
                                  aria-label="Edit your Instagram caption"
                                />
                              ) : (
                                <p className="rounded-xl border border-line bg-surface p-2.5 text-[13px] leading-relaxed text-ink-soft">
                                  {caption}
                                </p>
                              )
                            ) : (
                              <p className="text-[12px] leading-relaxed text-muted">
                                A shorter version, for a caption rather than a review.
                              </p>
                            )}

                            <div className="mt-2.5 flex flex-wrap gap-2">
                              {caption ? (
                                <>
                                  <Button size="sm" onClick={() => void shareReview(destination)}>
                                    Share
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => void copyAndOpen(destination)}
                                  >
                                    <Copy size={13} /> Copy
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setEditingCaption((value) => !value)}
                                  >
                                    <Pencil size={13} /> {editingCaption ? 'Done' : 'Edit'}
                                  </Button>
                                  <Button size="sm" variant="ghost" onClick={requestCaption}>
                                    <RefreshCw size={13} />
                                  </Button>
                                </>
                              ) : (
                                <Button size="sm" disabled={captioning} onClick={requestCaption}>
                                  <Sparkles size={13} />
                                  {captioning ? 'Writing…' : 'Generate Instagram caption'}
                                </Button>
                              )}
                            </div>
                          </div>
                        ) : destination.kind === 'google' ? (
                          <div className="mt-2.5">
                            <Button className="w-full" onClick={() => void copyAndOpen(destination)}>
                              <GoogleGlyph size={15} /> Post on Google
                            </Button>
                            <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                              Your review is copied. Google opens its review box — paste, pick your stars and
                              tap Post. Google only accepts reviews from your own account.
                            </p>
                          </div>
                        ) : (
                          <div className="mt-2.5 flex gap-2">
                            <Button
                              size="sm"
                              className="flex-1"
                              onClick={() => void shareReview(destination)}
                            >
                              Share
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              className="flex-1"
                              onClick={() => void copyAndOpen(destination)}
                            >
                              <Copy size={13} /> Copy &amp; open
                            </Button>
                          </div>
                        )}
                      </div>
                    )
                  })}

                <Button variant="ghost" className="w-full" onClick={keepPrivate}>
                  Keep it private
                </Button>
              </div>

              <button
                onClick={() => copy(draft)}
                className={cn(
                  'mt-4 inline-flex items-center gap-1.5 font-medium text-accent hover:underline',
                  context.destinations.length ? 'text-[12px]' : 'text-[14px]',
                )}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy review text'}
              </button>
            </Panel>
          ) : null}

          {step === 'done' ? (
            <Panel key="done" center>
              <span className="grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                <Check size={26} />
              </span>
              <h1
                className={cn(
                  'mt-4 font-semibold tracking-tight text-ink',
                  compact ? 'text-[18px]' : 'text-2xl',
                )}
              >
                Thank you! ❤️
              </h1>
              <p className="mt-2 max-w-[260px] text-[13px] leading-relaxed text-muted">
                {chosen
                  ? `Your review is copied — paste it on ${chosen.label} and you're done.`
                  : positive
                    ? `Your feedback reached the ${context.outletName} team.`
                    : `Thank you for telling us. The ${context.outletName} team will see this, and nothing has been posted publicly.`}
              </p>

              {!positive && !chosen && context.destinations.length ? (
                <div className="mt-6 w-full max-w-[280px] border-t border-line pt-4">
                  <p className="text-[12px] leading-relaxed text-muted">
                    You&rsquo;re also welcome to leave a public review. Entirely up to you.
                  </p>
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    {context.destinations.map((destination) => (
                      <button
                        key={destination.kind}
                        type="button"
                        onClick={() => openPublicly(destination)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-raised px-3 text-[12.5px] font-medium text-ink hover:border-brand-300"
                      >
                        {destination.kind === 'google' ? <GoogleGlyph size={13} /> : null}
                        Review on {destination.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </Panel>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  )
}

function Panel({ children, center = false }: { children: React.ReactNode; center?: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -16 }}
      transition={{ duration: 0.26 }}
      className={cn('flex min-h-full flex-1 flex-col', center && 'items-center justify-center text-center')}
    >
      {children}
    </motion.div>
  )
}
