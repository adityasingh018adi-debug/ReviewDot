/**
 * The review writer: how a customer's own feedback becomes their review.
 *
 * Browser-safe (the scan page imports it) — no SDK, no server imports.
 *
 * A **mood** changes how the review sounds, never what it says. Every mood here
 * is pure style. Ones that would add a fact ("came with family", "celebrating",
 * "regular here") are left out on purpose: the customer didn't say it, Google
 * removes reviews that misrepresent an experience, and the FTC's consumer-review
 * rule (16 CFR 465) covers reviews that do. `groundingIssues` still checks every
 * draft whatever the mood.
 */

export type MoodId =
  | 'natural'
  | 'warm'
  | 'excited'
  | 'casual'
  | 'friendly'
  | 'professional'
  | 'witty'
  | 'light'
  | 'heartfelt'
  | 'grateful'
  | 'calm'
  | 'playful'
  | 'elegant'
  | 'straightforward'
  | 'storyteller'
  | 'bubbly'
  | 'relaxed'
  | 'balanced'
  | 'poetic'
  | 'cheerful'

export type Mood = { id: MoodId; label: string; emoji: string; style: string }

export const MOODS: readonly Mood[] = [
  { id: 'natural', label: 'Natural', emoji: '🙂', style: 'plain and natural, like a normal person writing' },
  { id: 'warm', label: 'Warm', emoji: '🤗', style: 'warm and kind' },
  {
    id: 'excited',
    label: 'Excited',
    emoji: '🤩',
    style: 'energetic and excited, without exaggerating anything',
  },
  { id: 'casual', label: 'Casual', emoji: '😎', style: 'casual and conversational, like texting a friend' },
  { id: 'friendly', label: 'Friendly', emoji: '😊', style: 'friendly and approachable' },
  { id: 'professional', label: 'Professional', emoji: '💼', style: 'polished and professional' },
  { id: 'witty', label: 'Witty', emoji: '😏', style: 'witty, with a light clever touch, never sarcastic' },
  { id: 'light', label: 'Light & breezy', emoji: '🌤️', style: 'light and breezy, easy to read' },
  { id: 'heartfelt', label: 'Heartfelt', emoji: '💛', style: 'sincere and heartfelt' },
  { id: 'grateful', label: 'Grateful', emoji: '🙏', style: 'appreciative and thankful' },
  { id: 'calm', label: 'Calm', emoji: '🍃', style: 'calm and measured' },
  { id: 'playful', label: 'Playful', emoji: '🎈', style: 'playful and fun' },
  { id: 'elegant', label: 'Elegant', emoji: '✨', style: 'elegant and refined' },
  { id: 'straightforward', label: 'Straight to the point', emoji: '🎯', style: 'direct and to the point' },
  {
    id: 'storyteller',
    label: 'Storyteller',
    emoji: '📖',
    style: 'a short narrative in the order things happened, using only what they said',
  },
  { id: 'bubbly', label: 'Bubbly', emoji: '🫧', style: 'bubbly and upbeat' },
  { id: 'relaxed', label: 'Relaxed', emoji: '☕', style: 'relaxed and easygoing' },
  {
    id: 'balanced',
    label: 'Balanced',
    emoji: '⚖️',
    style: 'balanced and fair, keeping any reservations they mentioned',
  },
  {
    id: 'poetic',
    label: 'Poetic',
    emoji: '🌸',
    style: 'gently poetic and descriptive, without inventing details',
  },
  { id: 'cheerful', label: 'Cheerful', emoji: '😄', style: 'cheerful and positive' },
]

export type ReviewLength = 'short' | 'medium' | 'detailed'
export const LENGTHS: readonly { id: ReviewLength; label: string; guide: string }[] = [
  { id: 'short', label: 'Short', guide: 'one or two sentences' },
  { id: 'medium', label: 'Medium', guide: 'two to four sentences' },
  { id: 'detailed', label: 'Detailed', guide: 'four to six sentences, covering each thing they mentioned' },
]

export type ReviewLanguage = 'en' | 'hinglish' | 'hi'
export const LANGUAGES: readonly { id: ReviewLanguage; label: string; guide: string }[] = [
  { id: 'en', label: 'English', guide: 'English' },
  {
    id: 'hinglish',
    label: 'Hinglish',
    guide: 'Hinglish: Hindi and English mixed, written in the Latin alphabet',
  },
  { id: 'hi', label: 'हिंदी', guide: 'Hindi, in Devanagari script' },
]

/** Who writes the review: the customer chooses, or the business fixes one. */
export type WriterMode = 'choice' | 'ai' | 'manual'

export type ReviewWriterSettings = {
  mode: WriterMode
  /** Moods customers may pick from. Never empty. */
  moods: MoodId[]
  defaultMood: MoodId
  defaultLength: ReviewLength
  languages: ReviewLanguage[]
}

export const DEFAULT_WRITER: ReviewWriterSettings = {
  mode: 'choice',
  moods: MOODS.map((mood) => mood.id),
  defaultMood: 'natural',
  defaultLength: 'medium',
  languages: ['en', 'hinglish', 'hi'],
}

const MOOD_IDS = new Set<string>(MOODS.map((mood) => mood.id))
const LENGTH_IDS = new Set<string>(LENGTHS.map((length) => length.id))
const LANGUAGE_IDS = new Set<string>(LANGUAGES.map((language) => language.id))

export const isMood = (value: unknown): value is MoodId => typeof value === 'string' && MOOD_IDS.has(value)
export const isLength = (value: unknown): value is ReviewLength =>
  typeof value === 'string' && LENGTH_IDS.has(value)
export const isLanguage = (value: unknown): value is ReviewLanguage =>
  typeof value === 'string' && LANGUAGE_IDS.has(value)

/**
 * Settings as stored (organizations.review_writer, jsonb) made safe to use.
 * Anything missing, unknown or contradictory falls back to the default, so a
 * hand-edited or older value can never leave a customer with nothing to pick.
 */
export function parseWriterSettings(raw: unknown): ReviewWriterSettings {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const mode: WriterMode = value.mode === 'ai' || value.mode === 'manual' ? value.mode : 'choice'

  const moods = Array.isArray(value.moods) ? [...new Set(value.moods.filter(isMood))] : []
  const allowed = moods.length ? moods : DEFAULT_WRITER.moods
  const defaultMood =
    isMood(value.defaultMood) && allowed.includes(value.defaultMood) ? value.defaultMood : allowed[0]

  const languages = Array.isArray(value.languages) ? [...new Set(value.languages.filter(isLanguage))] : []

  return {
    mode,
    moods: allowed,
    defaultMood,
    defaultLength: isLength(value.defaultLength) ? value.defaultLength : DEFAULT_WRITER.defaultLength,
    languages: languages.length ? languages : ['en'],
  }
}

export const moodById = (id: MoodId): Mood => MOODS.find((mood) => mood.id === id) ?? MOODS[0]
