'use client'

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Chip, Field, Select } from '@/components/ui/Field'
import { updateReviewWriterAction } from '@/app-actions/workspace'
import {
  LANGUAGES,
  LENGTHS,
  MOODS,
  type MoodId,
  type ReviewLanguage,
  type ReviewWriterSettings,
  type WriterMode,
} from '@/lib/review-writer'

const MODES: { id: WriterMode; label: string; hint: string }[] = [
  {
    id: 'choice',
    label: 'Customer chooses',
    hint: 'Customers pick: write it themselves, or let AI write it from their words.',
  },
  { id: 'ai', label: 'AI writer only', hint: 'Every happy customer gets an AI draft they can edit.' },
  { id: 'manual', label: 'Manual only', hint: 'Customers write their own review. No AI.' },
]

/**
 * Owner settings for the review writer on the scan page.
 *
 * Moods only change how a draft sounds. The page says so, because a business
 * will reasonably wonder whether "Excited" makes the AI claim things.
 */
export function ReviewWriterForm({
  settings,
  canManage,
}: {
  settings: ReviewWriterSettings
  canManage: boolean
}) {
  const [mode, setMode] = useState<WriterMode>(settings.mode)
  const [moods, setMoods] = useState<MoodId[]>(settings.moods)
  const [defaultMood, setDefaultMood] = useState<MoodId>(settings.defaultMood)
  const [languages, setLanguages] = useState<ReviewLanguage[]>(settings.languages)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, setPending] = useState(false)

  const toggleMood = (id: MoodId) => {
    setSaved(false)
    setMoods((current) => {
      const next = current.includes(id) ? current.filter((m) => m !== id) : [...current, id]
      if (!next.includes(defaultMood) && next.length) setDefaultMood(next[0])
      return next
    })
  }

  const toggleLanguage = (id: ReviewLanguage) => {
    setSaved(false)
    setLanguages((current) => (current.includes(id) ? current.filter((l) => l !== id) : [...current, id]))
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    form.set('mode', mode)
    form.delete('moods')
    moods.forEach((id) => form.append('moods', id))
    form.delete('languages')
    ;(languages.length ? languages : ['en']).forEach((id) => form.append('languages', id))
    setError(null)
    setSaved(false)
    setPending(true)
    try {
      const result = await updateReviewWriterAction(form)
      if (result?.error) setError(result.error)
      else setSaved(true)
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setPending(false)
    }
  }

  const aiOn = mode !== 'manual'

  return (
    <form className="space-y-5" onSubmit={onSubmit}>
      <fieldset disabled={!canManage} className="space-y-5">
        <div>
          <p className="mb-2 text-[13px] font-medium text-ink-soft">Who writes the review</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {MODES.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={mode === option.id}
                onClick={() => {
                  setMode(option.id)
                  setSaved(false)
                }}
                className={
                  mode === option.id
                    ? 'rounded-2xl border border-accent bg-accent/10 p-3 text-left'
                    : 'rounded-2xl border border-line bg-surface p-3 text-left hover:border-line-strong'
                }
              >
                <span className="block text-[13px] font-semibold text-ink">{option.label}</span>
                <span className="mt-1 block text-[11px] leading-snug text-muted">{option.hint}</span>
              </button>
            ))}
          </div>
        </div>

        {aiOn ? (
          <>
            <div>
              <p className="text-[13px] font-medium text-ink-soft">
                Moods customers can pick{' '}
                <span className="text-faint">
                  ({moods.length} of {MOODS.length})
                </span>
              </p>
              <p className="mt-1 text-[11px] text-muted">
                A mood changes how the review sounds, never what it says. The AI only uses what the customer
                told you.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {MOODS.map((mood) => (
                  <Chip key={mood.id} selected={moods.includes(mood.id)} onClick={() => toggleMood(mood.id)}>
                    {mood.emoji} {mood.label}
                  </Chip>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Default mood">
                <Select
                  name="defaultMood"
                  value={defaultMood}
                  onChange={(event) => {
                    setDefaultMood(event.target.value as MoodId)
                    setSaved(false)
                  }}
                >
                  {MOODS.filter((mood) => moods.includes(mood.id)).map((mood) => (
                    <option key={mood.id} value={mood.id}>
                      {mood.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Default length">
                <Select
                  name="defaultLength"
                  defaultValue={settings.defaultLength}
                  onChange={() => setSaved(false)}
                >
                  {LENGTHS.map((length) => (
                    <option key={length.id} value={length.id}>
                      {length.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div>
              <p className="mb-2 text-[13px] font-medium text-ink-soft">Languages offered</p>
              <div className="flex flex-wrap gap-2">
                {LANGUAGES.map((language) => (
                  <Chip
                    key={language.id}
                    selected={languages.includes(language.id)}
                    onClick={() => toggleLanguage(language.id)}
                  >
                    {language.label}
                  </Chip>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            <input type="hidden" name="defaultMood" value={defaultMood} />
            <input type="hidden" name="defaultLength" value={settings.defaultLength} />
          </>
        )}
      </fieldset>

      {error ? (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="text-[13px] text-brand-600">Saved. Customers see this on their next scan.</p>
      ) : null}

      {canManage ? (
        <Button type="submit" disabled={pending || (aiOn && !moods.length)}>
          {pending ? 'Saving…' : 'Save review writer'}
        </Button>
      ) : (
        <p className="text-[12px] text-faint">Only an owner or admin can change these.</p>
      )}
    </form>
  )
}
