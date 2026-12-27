import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Sign-in by emailed code. One flow for sign-in and sign-up: Supabase creates
 * the account for a new address, and entering the code proves the address is
 * theirs, which is what team invitations rely on.
 */

const redirect = vi.fn((path: string) => {
  throw new Error(`REDIRECT:${path}`)
})
vi.mock('next/navigation', () => ({ redirect }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// limits are tested in auth-limits.test.ts; here every attempt is allowed
vi.mock('@/services/auth-limits.server', () => ({ authLimit: async () => null }))

const signInWithOtp = vi.fn()
const verifyOtp = vi.fn()
vi.mock('@/services/supabase.server', () => ({
  serverClient: async () => ({ auth: { signInWithOtp, verifyOtp } }),
}))

const getMemberships = vi.fn()
vi.mock('@/services/auth.server', () => ({
  ACTIVE_ORG_COOKIE: 'reviewdot-org',
  SupabaseAuthService: class {
    getMemberships = getMemberships
  },
}))

function form(fields: Record<string, string>) {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

async function actions() {
  return import('./auth')
}

beforeEach(() => {
  vi.resetModules()
  redirect.mockClear()
  signInWithOtp.mockReset().mockResolvedValue({ data: {}, error: null })
  verifyOtp.mockReset().mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null })
  getMemberships.mockReset().mockResolvedValue([])
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
})

describe('requestEmailCodeAction', () => {
  it('sends a code, creating the account if the address is new', async () => {
    const { requestEmailCodeAction } = await actions()
    const result = await requestEmailCodeAction(form({ email: ' New@Example.com ', fullName: 'Asha' }))
    expect(result.sent).toBe(true)
    expect(signInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'new@example.com',
        options: expect.objectContaining({ shouldCreateUser: true, data: { full_name: 'Asha' } }),
      }),
    )
  })

  it('keeps an invitation as the link destination', async () => {
    const { requestEmailCodeAction } = await actions()
    await requestEmailCodeAction(form({ email: 'a@example.com', next: '/join/abc123' }))
    const options = signInWithOtp.mock.calls[0][0].options
    expect(options.emailRedirectTo).toContain('/auth/callback?next=%2Fjoin%2Fabc123')
  })

  it('refuses a destination that would leave the site', async () => {
    const { requestEmailCodeAction } = await actions()
    await requestEmailCodeAction(form({ email: 'a@example.com', next: 'https://evil.example/' }))
    expect(signInWithOtp.mock.calls[0][0].options.emailRedirectTo).not.toContain('evil')
  })

  it('never sends without an address', async () => {
    const { requestEmailCodeAction } = await actions()
    expect((await requestEmailCodeAction(form({ email: 'nope' }))).error).toMatch(/valid email/)
    expect(signInWithOtp).not.toHaveBeenCalled()
  })

  it('explains the mail quota rather than passing Supabase text through', async () => {
    signInWithOtp.mockResolvedValue({ error: { code: 'over_email_send_rate_limit', status: 429, message: 'email rate limit exceeded' } })
    const { requestEmailCodeAction } = await actions()
    const result = await requestEmailCodeAction(form({ email: 'a@example.com' }))
    expect(result.sent).toBeUndefined()
    expect(result.error).toMatch(/could not send a code/)
  })
})

describe('verifyEmailCodeAction', () => {
  it('sends a new account to onboarding once the code checks out', async () => {
    const { verifyEmailCodeAction } = await actions()
    await expect(verifyEmailCodeAction(form({ email: 'a@example.com', token: '123 456' }))).rejects.toThrow(
      'REDIRECT:/onboarding',
    )
    // spaces in a pasted code are not part of it
    expect(verifyOtp).toHaveBeenCalledWith({ email: 'a@example.com', token: '123456', type: 'email' })
  })

  it('sends an existing member to the dashboard', async () => {
    getMemberships.mockResolvedValue([{ organizationId: 'o1' }])
    const { verifyEmailCodeAction } = await actions()
    await expect(verifyEmailCodeAction(form({ email: 'a@example.com', token: '123456' }))).rejects.toThrow(
      'REDIRECT:/app',
    )
  })

  it('honours an invitation over onboarding', async () => {
    const { verifyEmailCodeAction } = await actions()
    await expect(
      verifyEmailCodeAction(form({ email: 'a@example.com', token: '123456', next: '/join/abc123' })),
    ).rejects.toThrow('REDIRECT:/join/abc123')
  })

  it('does not sign anyone in on a wrong or expired code', async () => {
    verifyOtp.mockResolvedValue({ data: { session: null }, error: { code: 'otp_expired', status: 403 } })
    const { verifyEmailCodeAction } = await actions()
    const result = await verifyEmailCodeAction(form({ email: 'a@example.com', token: '000000' }))
    expect(result.error).toMatch(/wrong or has expired/)
    expect(redirect).not.toHaveBeenCalled()
  })

  it('rejects something that is not a code without asking Supabase', async () => {
    const { verifyEmailCodeAction } = await actions()
    expect((await verifyEmailCodeAction(form({ email: 'a@example.com', token: '12' }))).error).toMatch(/code/)
    expect(verifyOtp).not.toHaveBeenCalled()
  })
})
