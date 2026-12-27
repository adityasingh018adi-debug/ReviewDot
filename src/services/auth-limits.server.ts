import { createHash } from 'node:crypto'
import { headers } from 'next/headers'
import { clientIp } from '@/lib/rate-limit'
import { checkLimit, retryAfterSeconds } from './rate-limit.server'

/**
 * Limits on the sign-in paths (audit H6).
 *
 * Supabase limits these too, but per project: once its mailer quota is spent,
 * nobody at all can get a code, so one script could lock every customer out.
 * These limits are per address AND per email, so a script is stopped at its own
 * address and a flood aimed at one person's inbox is stopped at that inbox,
 * without touching anyone else.
 *
 * The email is hashed before it becomes a key: rate_limits is a table, and an
 * address must not end up in one just because someone typed it into a form.
 */

export type AuthLimitKind = 'code-request' | 'code-verify' | 'password' | 'sign-up' | 'reset'

/** [per email, per address], each as max per window in seconds. */
export const AUTH_LIMITS: Record<AuthLimitKind, { email: [number, number]; ip: [number, number] }> = {
  // a code a minute is plenty; the form counts down 60s between sends
  'code-request': { email: [3, 10 * 60], ip: [10, 10 * 60] },
  // a 6-digit code must not be guessable: a few tries per code's lifetime
  'code-verify': { email: [8, 10 * 60], ip: [30, 10 * 60] },
  password: { email: [10, 15 * 60], ip: [30, 15 * 60] },
  'sign-up': { email: [3, 60 * 60], ip: [5, 60 * 60] },
  reset: { email: [3, 60 * 60], ip: [10, 60 * 60] },
}

export function emailKey(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32)
}

/** Null when allowed, otherwise the message to show. */
export async function authLimit(kind: AuthLimitKind, email: string): Promise<string | null> {
  const limits = AUTH_LIMITS[kind]
  const ip = clientIp(await headers())

  for (const [key, [max, windowSeconds]] of [
    [`auth:${kind}:ip:${ip}`, limits.ip],
    [`auth:${kind}:email:${emailKey(email)}`, limits.email],
  ] as const) {
    const verdict = await checkLimit(key, max, windowSeconds)
    if (!verdict.ok) {
      console.log(JSON.stringify({ level: 'info', scope: 'auth.limit', kind }))
      const minutes = Math.max(1, Math.ceil(retryAfterSeconds(verdict) / 60))
      return `Too many attempts. Please wait ${minutes} minute${minutes === 1 ? '' : 's'} and try again.`
    }
  }
  return null
}
