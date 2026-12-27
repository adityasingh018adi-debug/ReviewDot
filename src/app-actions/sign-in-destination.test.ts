import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Where a sign-in lands.
 *
 * The rule has two halves and the second is the one worth testing. Deciding
 * from membership sends a brand-new account to onboarding instead of bouncing
 * it off the dashboard — but applied on its own it would also send an invited
 * person there, and they have no workspace precisely because they are on their
 * way to join somebody else's. An explicit destination has to win.
 */

const redirect = vi.fn((path: string) => {
  throw new Error(`REDIRECT:${path}`)
})
vi.mock('next/navigation', () => ({ redirect }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// limits are tested in auth-limits.test.ts; here every attempt is allowed
vi.mock('@/services/auth-limits.server', () => ({ authLimit: async () => null }))

const signInWithPassword = vi.fn()
const resend = vi.fn()
vi.mock('@/services/supabase.server', () => ({
  serverClient: async () => ({ auth: { signInWithPassword, resend } }),
}))

const getMemberships = vi.fn()
vi.mock('@/services/auth.server', () => ({
  ACTIVE_ORG_COOKIE: 'reviewdot-org',
  SupabaseAuthService: class {
    getMemberships = getMemberships
  },
}))

const membership = {
  organizationId: 'org-1',
  organizationName: 'Love & Latte',
  role: 'OWNER',
  assignedOutletIds: [],
}

async function signIn(fields: Record<string, string>) {
  const { signInAction } = await import('./auth')
  const form = new FormData()
  form.set('email', 'someone@example.com')
  form.set('password', 'correct-horse')
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  return signInAction(form)
}

describe('signInAction', () => {
  beforeEach(() => {
    vi.resetModules()
    redirect.mockClear()
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    signInWithPassword.mockResolvedValue({
      data: { session: { user: { id: 'u1' } } },
      error: null,
    })
    getMemberships.mockResolvedValue([membership])
  })

  it('sends an existing member to the dashboard', async () => {
    await expect(signIn({})).rejects.toThrow('REDIRECT:/app')
  })

  it('sends an account with no workspace straight to onboarding', async () => {
    // not to /app, which would only bounce them here a request later
    getMemberships.mockResolvedValue([])
    await expect(signIn({})).rejects.toThrow('REDIRECT:/onboarding')
  })

  it('honours an invitation over onboarding', async () => {
    // the whole point of an invitation is joining somebody else's workspace;
    // onboarding would have them create a second business instead
    getMemberships.mockResolvedValue([])
    await expect(signIn({ next: '/join/2f6c8a1b' })).rejects.toThrow('REDIRECT:/join/2f6c8a1b')
  })

  it('honours a requested page for an existing member', async () => {
    await expect(signIn({ next: '/app/settings' })).rejects.toThrow('REDIRECT:/app/settings')
  })

  it('refuses a destination that would leave the site, and still decides', async () => {
    getMemberships.mockResolvedValue([])
    await expect(signIn({ next: 'https://evil.example' })).rejects.toThrow('REDIRECT:/onboarding')
  })

  it('does not redirect at all when the credentials are wrong', async () => {
    signInWithPassword.mockResolvedValue({ data: {}, error: new Error('bad') })
    const result = await signIn({})
    expect(result.error).toMatch(/did not match/i)
    expect(redirect).not.toHaveBeenCalled()
  })

  it('still lands somewhere useful when the membership read fails', async () => {
    // The password was correct and a session exists. A failed lookup says
    // nothing about whether this person has a workspace, so it must not answer
    // the question — /app resolves it again behind a layout that can retry.
    // Choosing /onboarding here would ask an established owner to create a
    // second business.
    getMemberships.mockRejectedValue(new Error('auth server unreachable'))
    await expect(signIn({})).rejects.toThrow('REDIRECT:/app')
  })

  it('does not redirect when no session came back', async () => {
    signInWithPassword.mockResolvedValue({ data: { session: null }, error: null })
    const result = await signIn({})
    expect(result.error).toMatch(/could not start a session/i)
    expect(redirect).not.toHaveBeenCalled()
  })

  describe('when Supabase refuses', () => {
    const refuse = (error: Record<string, unknown>) =>
      signInWithPassword.mockResolvedValue({ data: { session: null }, error })

    beforeEach(() => {
      resend.mockReset().mockResolvedValue({ error: null })
    })

    it('keeps one message for a wrong password, so accounts cannot be discovered', async () => {
      refuse({ code: 'invalid_credentials', status: 400 })
      await expect(signIn({})).resolves.toEqual({ error: 'Those details did not match an account.' })
      expect(resend).not.toHaveBeenCalled()
    })

    it('says an unconfirmed address is unconfirmed, and resends the link', async () => {
      // it used to say "did not match", which reads as a wrong password forever
      refuse({ code: 'email_not_confirmed', status: 400 })
      const result = await signIn({})
      expect(result.error).toMatch(/Confirm your email address first/)
      expect(resend).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'signup', email: 'someone@example.com' }),
      )
      expect(redirect).not.toHaveBeenCalled()
    })

    it('still answers when the resend itself fails', async () => {
      refuse({ code: 'email_not_confirmed', status: 400 })
      resend.mockImplementation(async () => {
        throw new Error('rate limited')
      })
      await expect(signIn({})).resolves.toMatchObject({ error: expect.stringMatching(/Confirm your email/) })
    })

    it('tells a rate limit apart from a wrong password', async () => {
      refuse({ code: 'over_request_rate_limit', status: 429 })
      await expect(signIn({})).resolves.toEqual({ error: expect.stringMatching(/Too many attempts/) })
    })

    it('tells an unreachable auth server apart from a wrong password', async () => {
      refuse({ name: 'AuthRetryableFetchError', status: 0 })
      await expect(signIn({})).resolves.toEqual({ error: expect.stringMatching(/could not reach/) })
      refuse({ code: 'unexpected_failure', status: 500 })
      await expect(signIn({})).resolves.toEqual({ error: expect.stringMatching(/could not reach/) })
    })
  })
})
