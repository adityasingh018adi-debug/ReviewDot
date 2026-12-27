import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  configured: true,
  lookup: { status: 'ok', context: { campaignId: 'camp-1', organizationId: 'org-1' } } as unknown,
  session: null as null | { campaign_id: string; created_at: string },
}))

vi.mock('./supabase', () => ({ isSupabaseConfigured: () => state.configured }))
vi.mock('./scan-context', () => ({ resolveScan: async () => state.lookup }))
vi.mock('./supabase.server', () => ({
  serviceClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.session }) }) }),
    }),
  }),
}))

import { SESSION_MAX_AGE_MS, authorizeJourneyDraft } from './review-journey.server'

const NOW = Date.parse('2026-12-28T10:00:00Z')
const SESSION = '4f9c1d2e-0000-4000-8000-000000000001'

beforeEach(() => {
  state.configured = true
  state.lookup = { status: 'ok', context: { campaignId: 'camp-1', organizationId: 'org-1' } }
  state.session = { campaign_id: 'camp-1', created_at: new Date(NOW - 60_000).toISOString() }
})

const ask = (over: Partial<Parameters<typeof authorizeJourneyDraft>[0]> = {}) =>
  authorizeJourneyDraft({ publicId: 'k7m2p9qrst', sessionId: SESSION, rating: 5, now: NOW, ...over })

describe('authorizeJourneyDraft', () => {
  it('allows a 4–5★ customer on a live code with their own recent session', async () => {
    expect((await ask()).ok).toBe(true)
    expect((await ask({ rating: 4 })).ok).toBe(true)
  })

  it('never drafts for 1–3★ feedback', async () => {
    for (const rating of [1, 2, 3]) expect(await ask({ rating })).toMatchObject({ ok: false, status: 403 })
  })

  it('refuses a code that is unknown, paused or archived', async () => {
    for (const status of ['not-found', 'paused', 'archived']) {
      state.lookup = { status }
      expect(await ask()).toMatchObject({ ok: false, status: 404 })
    }
  })

  it('refuses without a session, or with one from another campaign', async () => {
    expect(await ask({ sessionId: undefined })).toMatchObject({ ok: false, status: 400 })
    state.session = null
    expect(await ask()).toMatchObject({ ok: false, status: 403 })
    state.session = { campaign_id: 'someone-else', created_at: new Date(NOW).toISOString() }
    expect(await ask()).toMatchObject({ ok: false, status: 403 })
  })

  it('refuses a session from an earlier visit', async () => {
    state.session = { campaign_id: 'camp-1', created_at: new Date(NOW - SESSION_MAX_AGE_MS - 1).toISOString() }
    expect(await ask()).toMatchObject({ ok: false, status: 403 })
  })

  it('in a demo deployment, a live code is enough', async () => {
    state.configured = false
    expect((await ask({ sessionId: undefined })).ok).toBe(true)
  })
})
