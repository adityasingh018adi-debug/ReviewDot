import { beforeEach, describe, expect, it, vi } from 'vitest'

const ip = vi.hoisted(() => ({ value: '203.0.113.7' }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': ip.value }) }))
vi.mock('./supabase', () => ({ isSupabaseConfigured: () => false }))

import { AUTH_LIMITS, authLimit, emailKey } from './auth-limits.server'
import { limiter } from '@/lib/rate-limit'

beforeEach(() => {
  ip.value = '203.0.113.7'
  limiter.reset()
})

describe('authLimit', () => {
  it('stops one inbox being flooded with codes, from any number of addresses', async () => {
    const [max] = AUTH_LIMITS['code-request'].email
    for (let i = 0; i < max; i++) {
      ip.value = `198.51.100.${i}`
      expect(await authLimit('code-request', 'victim@example.com')).toBeNull()
    }
    ip.value = '198.51.100.250'
    expect(await authLimit('code-request', 'victim@example.com')).toMatch(/Too many attempts/)
    // someone else is unaffected
    expect(await authLimit('code-request', 'other@example.com')).toBeNull()
  })

  it('stops one address cycling through emails', async () => {
    const [max] = AUTH_LIMITS['sign-up'].ip
    for (let i = 0; i < max; i++) expect(await authLimit('sign-up', `bot${i}@example.com`)).toBeNull()
    expect(await authLimit('sign-up', 'bot-next@example.com')).toMatch(/Too many attempts/)
  })

  it('keeps a 6-digit code out of reach of guessing', () => {
    const [perEmail] = AUTH_LIMITS['code-verify'].email
    expect(perEmail).toBeLessThanOrEqual(10)
  })

  it('never puts an email address into a key', () => {
    const key = emailKey('Person@Example.com')
    expect(key).not.toContain('@')
    expect(key).toBe(emailKey(' person@example.com '))
  })
})
