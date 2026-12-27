import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Sign-up failures. A live test on reviewdot.in showed Supabase's raw text,
 * "email rate limit exceeded", to a brand-new customer. That one is the
 * project's mail quota, not anything they did.
 */

vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// limits are tested in auth-limits.test.ts; here every attempt is allowed
vi.mock('@/services/auth-limits.server', () => ({ authLimit: async () => null }))
const signUp = vi.fn()
vi.mock('@/services/supabase.server', () => ({ serverClient: async () => ({ auth: { signUp } }) }))
vi.mock('@/services/auth.server', () => ({ ACTIVE_ORG_COOKIE: 'reviewdot-org', SupabaseAuthService: class {} }))

async function signUpWith(error: Record<string, unknown>) {
  signUp.mockResolvedValue({ data: { session: null, user: null }, error })
  const { signUpAction } = await import('./auth')
  const form = new FormData()
  form.set('email', 'new@example.com')
  form.set('password', 'long-enough-password')
  return signUpAction(form)
}

describe('signUpAction failures', () => {
  beforeEach(() => {
    vi.resetModules()
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
  })

  it('explains the mail quota instead of passing "email rate limit exceeded" through', async () => {
    const result = await signUpWith({ code: 'over_email_send_rate_limit', status: 429, message: 'email rate limit exceeded' })
    expect(result.error).toMatch(/could not send your confirmation email/)
    expect(result.error).not.toMatch(/rate limit exceeded/)
  })

  it('keeps Supabase’s own wording for what the person typed', async () => {
    const result = await signUpWith({ code: 'email_address_invalid', status: 400, message: 'Email address "x@y" is invalid' })
    expect(result.error).toBe('Email address "x@y" is invalid')
  })

  it('reads an unreachable auth server as an outage', async () => {
    const result = await signUpWith({ name: 'AuthRetryableFetchError', status: 0, message: 'fetch failed' })
    expect(result.error).toMatch(/could not reach/)
  })
})
