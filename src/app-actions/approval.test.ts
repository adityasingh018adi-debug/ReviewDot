import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Approving a business. The database function checks the platform-admin flag
 * itself; these pin that the action never even calls it for anyone else, and
 * only ever passes one of the three known decisions.
 */

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
const after = vi.fn()
vi.mock('next/server', () => ({ after }))
const notifyDecision = vi.fn()
vi.mock('@/services/notifications.server', () => ({ notifyDecision }))

const rpc = vi.fn()
vi.mock('@/services/supabase.server', () => ({ serverClient: async () => ({ rpc }) }))

const getWorkspaceSession = vi.fn()
vi.mock('@/services/auth.server', () => ({ getWorkspaceSession }))
vi.mock('@/services/supabase', () => ({ isSupabaseConfigured: () => true }))

function form(fields: Record<string, string>) {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

const admin = {
  user: { id: 'u1', email: 'a@example.com', isPlatformAdmin: true },
  memberships: [],
  active: null,
}
const owner = { ...admin, user: { ...admin.user, isPlatformAdmin: false } }

beforeEach(() => {
  vi.resetModules()
  rpc.mockReset().mockResolvedValue({ error: null })
  getWorkspaceSession.mockReset()
  after.mockReset()
  notifyDecision.mockReset()
})

describe('reviewOrganizationAction', () => {
  it('lets a platform admin approve, with a note', async () => {
    getWorkspaceSession.mockResolvedValue(admin)
    const { reviewOrganizationAction } = await import('./approval')
    const result = await reviewOrganizationAction(
      form({ organizationId: 'org1', decision: 'approved', note: ' welcome ' }),
    )
    expect(result).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('app_review_organization', {
      org: 'org1',
      decision: 'approved',
      note: 'welcome',
    })
    // The owner hears about it, after the response.
    expect(after).toHaveBeenCalledTimes(1)
    await after.mock.calls[0][0]()
    expect(notifyDecision).toHaveBeenCalledWith('org1', 'approved', 'welcome')
  })

  it('refuses a business owner without touching the database', async () => {
    getWorkspaceSession.mockResolvedValue(owner)
    const { reviewOrganizationAction } = await import('./approval')
    const result = await reviewOrganizationAction(form({ organizationId: 'org1', decision: 'approved' }))
    expect(result.error).toMatch(/platform admin/)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('refuses someone signed out', async () => {
    getWorkspaceSession.mockResolvedValue(null)
    const { reviewOrganizationAction } = await import('./approval')
    expect(
      (await reviewOrganizationAction(form({ organizationId: 'org1', decision: 'approved' }))).error,
    ).toBeTruthy()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('refuses a decision it does not know', async () => {
    getWorkspaceSession.mockResolvedValue(admin)
    const { reviewOrganizationAction } = await import('./approval')
    expect(
      (await reviewOrganizationAction(form({ organizationId: 'org1', decision: 'superuser' }))).error,
    ).toBeTruthy()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('explains when the database has not been updated yet', async () => {
    getWorkspaceSession.mockResolvedValue(admin)
    rpc.mockResolvedValue({ error: { code: 'PGRST202', message: 'not found' } })
    const { reviewOrganizationAction } = await import('./approval')
    expect(
      (await reviewOrganizationAction(form({ organizationId: 'org1', decision: 'approved' }))).error,
    ).toMatch(/0021/)
  })
})
