import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { appMode } from '@/lib/app-mode'
import { BUILD_LABEL } from '@/lib/build-info'

/**
 * What this deployment is, from the outside: which build is live, which mode
 * it runs in, and whether it has what it needs to serve. Enough to confirm a
 * deploy landed, and nothing an attacker can use.
 *
 * It used to list every secret by name with whether it was set, and echo the
 * caller's host headers and cookie names (audit L1). That was for diagnosing
 * the sign-in problems and has done its job. `ready` folds the configuration
 * into one answer; which variable is missing is in the server log, not here.
 *
 * `forwardedHops` is how many addresses this request's x-forwarded-for carried
 * — a count, never an address. It confirms how many proxies stand in front of
 * the app, which TRUSTED_PROXY_HOPS must match (see clientIp).
 */
export const dynamic = 'force-dynamic'

const REQUIRED = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'NEXT_PUBLIC_SITE_URL',
  'VISITOR_SALT',
] as const

export async function GET() {
  const head = await headers()
  const missing = REQUIRED.filter((name) => !process.env[name]?.trim())
  if (missing.length) console.warn(JSON.stringify({ scope: 'health', missing }))

  return NextResponse.json(
    {
      build: BUILD_LABEL,
      mode: appMode(),
      ready: missing.length === 0,
      forwardedHops: (head.get('x-forwarded-for') ?? '').split(',').filter((part) => part.trim()).length,
      checkedAt: new Date().toISOString(),
    },
    { headers: { 'cache-control': 'no-store' } },
  )
}
