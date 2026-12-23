import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * The callback must send people back to the site's own address. Behind
 * Hostinger's proxy the request's origin is the bound address, 0.0.0.0:3000,
 * and a failed Google sign-in on reviewdot.in landed on "This site can't be
 * reached".
 */

const exchangeCodeForSession = vi.fn()
vi.mock('@/services/supabase.server', () => ({
  serverClient: async () => ({ auth: { exchangeCodeForSession } }),
}))
vi.mock('@/services/auth.server', () => ({
  SupabaseAuthService: class {
    getMemberships = async () => [{ organizationId: 'o1' }]
  },
}))

const BOUND = 'https://0.0.0.0:3000'

async function callback(query: string) {
  const { GET } = await import('../../app/auth/callback/route')
  const response = await GET(new NextRequest(`${BOUND}/auth/callback${query}`))
  return response.headers.get('location') ?? ''
}

beforeEach(() => {
  vi.resetModules()
  exchangeCodeForSession.mockReset()
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
  process.env.NEXT_PUBLIC_SITE_URL = 'https://reviewdot.in'
})

describe('auth callback redirects', () => {
  it('reports a provider error on the real site, not the bound address', async () => {
    const location = await callback('?error=server_error&error_description=Unable+to+exchange+external+code')
    expect(location).toBe('https://reviewdot.in/login?error=link')
  })

  it('reports a refused code on the real site', async () => {
    exchangeCodeForSession.mockResolvedValue({ data: {}, error: { message: 'bad code' } })
    expect(await callback('?code=abc')).toBe('https://reviewdot.in/login?error=link')
  })

  it('signs in and lands on the real site', async () => {
    exchangeCodeForSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null })
    expect(await callback('?code=abc')).toBe('https://reviewdot.in/app')
  })

  it('keeps an in-site destination and drops an off-site one', async () => {
    exchangeCodeForSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null })
    expect(await callback('?code=abc&next=%2Fjoin%2Ftok')).toBe('https://reviewdot.in/join/tok')
    expect(await callback('?code=abc&next=https%3A%2F%2Fevil.example')).not.toContain('evil')
  })
})
