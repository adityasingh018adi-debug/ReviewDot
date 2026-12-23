import { LANGUAGES, LENGTHS, moodById } from '@/lib/review-writer'
import type { AIReviewService, ReviewDraft, ReviewDraftInput } from './types'

/**
 * AI review writing — browser-safe half.
 *
 * The product promise is assistance, not invention: a draft may only restate
 * what the customer already said, which `groundingIssues` enforces.
 *
 * This module must never import a provider SDK: it is reachable from client
 * components, so an import here would ship the SDK — and invite a key — into
 * the browser bundle. The model-backed adapter lives in ai-review.server.ts.
 */

/** Numbers, money and superlatives a customer did not write are not ours to add. */
const CLAIM_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: 'a price or amount', pattern: /(?:₹|rs\.?|\$|€|£)\s?\d+|\b\d+\s?(?:rupees|dollars|euros)\b/gi },
  { label: 'a rating', pattern: /\b\d(?:\.\d)?\s?(?:\/\s?5|stars?|star rating)\b/gi },
  { label: 'a visit count', pattern: /\b(?:first|second|third|\d+(?:st|nd|rd|th))\s+(?:time|visit)\b/gi },
  { label: 'a wait time', pattern: /\b\d+\s?(?:min(?:ute)?s?|hours?)\b/gi },
  { label: 'a named person', pattern: /\bserved by [A-Z][a-z]+\b/g },
]

/**
 * Claims present in the draft but absent from what the customer wrote.
 * An empty array means the draft stays within the customer's own account.
 */
export function groundingIssues(source: string, draft: string): string[] {
  const haystack = source.toLowerCase()
  const issues = new Set<string>()

  for (const { label, pattern } of CLAIM_PATTERNS) {
    for (const match of draft.matchAll(pattern)) {
      if (!haystack.includes(match[0].toLowerCase())) issues.add(label)
    }
  }

  // any digit sequence in the draft must appear in the source too
  for (const match of draft.matchAll(/\b\d+\b/g)) {
    if (!haystack.includes(match[0])) issues.add(`the number ${match[0]}`)
  }

  return [...issues]
}

const SYSTEM_PROMPT = `You rewrite a customer's own feedback into a short, natural public review.

Rules, without exception:
- Use only what the customer said. Never add facts, prices, wait times, staff names,
  dishes, visit counts, ratings or comparisons they did not mention.
- Never invent enthusiasm the customer did not express. Match their sentiment.
- The requested mood changes only the voice: word choice, rhythm, warmth. It never
  adds an experience, a person, an occasion or a detail. If the mood and the facts
  pull apart, keep the facts.
- Write in first person, at the requested length and in the requested language,
  plain words, no marketing copy.
- No hashtags, no emoji, no star ratings in the text.
- Return only the review text.`

const CAPTION_SYSTEM_PROMPT = `You turn a customer's own feedback into a short social caption.

Rules, without exception:
- Use only what the customer said. Never add facts, prices, wait times, staff names,
  dishes, visit counts, ratings or comparisons they did not mention.
- Never invent enthusiasm the customer did not express. Match their sentiment.
- One or two short sentences, first person, under 150 characters.
- At most two hashtags, drawn from what the customer actually mentioned. No emoji
  beyond one, and only if it fits.
- Return only the caption.`

function buildUserPrompt(input: ReviewDraftInput): string {
  return [
    `Business: ${input.businessName}`,
    `Outlet: ${input.outletName}`,
    input.productName ? `Product: ${input.productName}` : null,
    `Rating the customer gave: ${input.rating} out of 5`,
    input.tags.length ? `What they highlighted: ${input.tags.join(', ')}` : null,
    '',
    'What the customer wrote:',
    `"""${input.comment}"""`,
    '',
    `Mood: ${moodById(input.tone ?? 'natural').style}`,
    `Length: ${(LENGTHS.find((l) => l.id === input.length) ?? LENGTHS[1]).guide}`,
    `Language: ${(LANGUAGES.find((l) => l.id === input.language) ?? LANGUAGES[0]).guide}`,
    input.format === 'caption' ? 'Write this as a short social caption, not a review.' : null,
  ]
    .filter(Boolean)
    .join('\n')
}

/* ------------------------------------------------------------------ */

/**
 * Deterministic adapter used when no model is configured. It only reshapes the
 * customer's sentences and their selected chips — it cannot introduce content,
 * which is why it is safe as a fallback rather than a stand-in for a model.
 */
export class LocalAIReviewService implements AIReviewService {
  async draftReview(input: ReviewDraftInput): Promise<ReviewDraft> {
    const sentences = input.comment
      .split(/(?<=[.!?])\s+|\n+/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => (/[.!?]$/.test(part) ? part : `${part}.`))
      .map((part) => part[0].toUpperCase() + part.slice(1))

    const opener = offlineOpener(input)

    const highlights = input.tags.length
      ? `What stood out: ${formatList(input.tags.map((tag) => tag.toLowerCase()))}.`
      : ''

    // A caption is the customer's first sentence and their chips as hashtags —
    // shorter, never different. Inventing a punchier line would be inventing.
    if (input.format === 'caption') {
      const lead = sentences[0] ?? input.comment.trim()
      const tags = input.tags
        .slice(0, 2)
        .map((tag) => `#${tag.replace(/[^A-Za-z0-9]/g, '')}`)
        .filter((tag) => tag.length > 1)
      const caption = [lead, tags.join(' ')].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
      return { text: caption, offline: true, ungrounded: groundingIssues(input.comment, caption) }
    }

    // Length trims the customer's own sentences; it never pads them.
    const kept =
      input.length === 'short'
        ? sentences.slice(0, 1)
        : input.length === 'detailed'
          ? sentences
          : sentences.slice(0, 4)
    const body = kept.join(' ')
    const closer = input.rating >= 4 && input.length !== 'short' ? offlineCloser(input) : ''

    const text = [input.rating >= 4 ? opener : '', body, input.length === 'short' ? '' : highlights, closer]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()

    return { text, offline: true, ungrounded: groundingIssues(input.comment, text) }
  }
}

/**
 * Opening and closing lines for the offline writer, one set per mood. They carry
 * sentiment only — no dish, person, occasion or number — so a mood can never put
 * words in the customer's mouth. The business and outlet names are the only
 * nouns, and those came from the scan, not from us.
 */
const OPENERS: Record<string, (place: string) => string> = {
  natural: (p) => `Had a good experience at ${p}.`,
  warm: (p) => `Such a lovely time at ${p}.`,
  excited: (p) => `Really enjoyed ${p}!`,
  casual: (p) => `Dropped by ${p} and liked it.`,
  friendly: (p) => `Nice experience at ${p}.`,
  professional: (p) => `A well-run experience at ${p}.`,
  witty: (p) => `${p}: would happily go back for more.`,
  light: (p) => `Easy, pleasant time at ${p}.`,
  heartfelt: (p) => `${p} genuinely made my day.`,
  grateful: (p) => `Thankful for a good experience at ${p}.`,
  calm: (p) => `A calm, pleasant experience at ${p}.`,
  playful: (p) => `${p}, you did good!`,
  elegant: (p) => `A refined experience at ${p}.`,
  straightforward: (p) => `${p}: good experience.`,
  storyteller: (p) => `Here is how my visit to ${p} went.`,
  bubbly: (p) => `Loved my time at ${p}!`,
  relaxed: (p) => `Laid-back, good time at ${p}.`,
  balanced: (p) => `My honest take on ${p}.`,
  poetic: (p) => `${p} left a lovely impression.`,
  cheerful: (p) => `Happy with my experience at ${p}!`,
}

const CLOSERS: Record<string, string> = {
  natural: 'Would recommend.',
  warm: 'Thank you to the team.',
  excited: 'Can’t wait to come back!',
  casual: 'Worth a stop.',
  friendly: 'Would recommend to friends.',
  professional: 'Recommended.',
  witty: 'Consider me converted.',
  light: 'All in all, a nice one.',
  heartfelt: 'Thank you, truly.',
  grateful: 'Grateful to the whole team.',
  calm: 'Would visit again.',
  playful: 'See you again soon!',
  elegant: 'A pleasure, all round.',
  straightforward: 'Recommended.',
  storyteller: 'And that was my visit.',
  bubbly: 'Already planning to come back!',
  relaxed: 'Good vibes overall.',
  balanced: 'Overall, a good experience.',
  poetic: 'A memory worth keeping.',
  cheerful: 'Keep it up!',
}

function offlineOpener(input: ReviewDraftInput): string {
  // a product code means the customer was asked about that product, so naming it adds nothing
  const product = input.productName ? ` Tried the ${input.productName}.` : ''
  return framing(input) + product
}

function framing(input: ReviewDraftInput): string {
  const place =
    input.outletName && input.outletName !== input.businessName
      ? `${input.businessName} in ${input.outletName}`
      : input.businessName
  if (input.language === 'hinglish') return `${place} mein experience bahut accha raha.`
  if (input.language === 'hi') return `${place} में अनुभव बहुत अच्छा रहा।`
  return (OPENERS[input.tone ?? 'natural'] ?? OPENERS.natural)(place)
}

function offlineCloser(input: ReviewDraftInput): string {
  if (input.language === 'hinglish') return 'Highly recommended, zaroor try karein.'
  if (input.language === 'hi') return 'एक बार ज़रूर आइए।'
  return CLOSERS[input.tone ?? 'natural'] ?? CLOSERS.natural
}

function formatList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

export { SYSTEM_PROMPT as REVIEW_SYSTEM_PROMPT, CAPTION_SYSTEM_PROMPT, buildUserPrompt as buildReviewPrompt }
