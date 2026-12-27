import { isSupabaseConfigured } from './supabase'
import { serviceClient } from './supabase.server'
import { resolveScan, type ScanContext } from './scan-context'

/**
 * Who may ask for an AI review draft, and on whose account.
 *
 * `/api/ai/review` has to stay public: the customer scanning a code has no
 * account. Before this it was also unbound — anyone could send any text and
 * get a model call billed to nobody. Now a customer's draft must name:
 *
 *   - a live campaign, by its public code (re-resolved here, never trusted),
 *   - the scan session that page view opened, belonging to that campaign and
 *     recent enough to be the same visit,
 *   - a rating of 4 or 5 — 1–3★ customers go to the team and get no draft.
 *
 * The business, outlet and product names in the prompt come from the
 * campaign, not from the request.
 */

/** A visit longer than this is not the visit that opened the session. */
export const SESSION_MAX_AGE_MS = 3 * 60 * 60 * 1000
export const MIN_DRAFT_RATING = 4

export type JourneyVerdict =
  | { ok: true; context: ScanContext }
  | { ok: false; status: 400 | 403 | 404; reason: string }

export async function authorizeJourneyDraft(input: {
  publicId: string
  sessionId: string | undefined
  rating: number
  now?: number
}): Promise<JourneyVerdict> {
  if (input.rating < MIN_DRAFT_RATING) {
    return { ok: false, status: 403, reason: 'Drafts are offered for 4 and 5 star feedback.' }
  }

  const lookup = await resolveScan(input.publicId)
  if (lookup.status !== 'ok') return { ok: false, status: 404, reason: 'This code is not active.' }

  // Demo deployments have no sessions to check; the code itself is the bound.
  if (!isSupabaseConfigured()) return { ok: true, context: lookup.context }

  if (!input.sessionId) return { ok: false, status: 400, reason: 'Scan the code again to continue.' }

  const { data } = await serviceClient()
    .from('customer_sessions')
    .select('campaign_id, created_at')
    .eq('id', input.sessionId)
    .maybeSingle()

  const row = data as { campaign_id: string; created_at: string } | null
  if (!row || row.campaign_id !== lookup.context.campaignId) {
    return { ok: false, status: 403, reason: 'Scan the code again to continue.' }
  }
  const age = (input.now ?? Date.now()) - new Date(row.created_at).getTime()
  if (!(age >= 0 && age <= SESSION_MAX_AGE_MS)) {
    return { ok: false, status: 403, reason: 'Scan the code again to continue.' }
  }

  return { ok: true, context: lookup.context }
}
