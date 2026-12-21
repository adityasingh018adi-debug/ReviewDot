/**
 * The Supabase project URL, reduced to what the client libraries expect.
 *
 * The libraries append their own paths (`/auth/v1/…`, `/rest/v1/…`) to this
 * value. Supabase's dashboard shows more than one URL, and pasting the REST
 * one — `https://ref.supabase.co/rest/v1/` — into NEXT_PUBLIC_SUPABASE_URL
 * produced `…/rest/v1/auth/v1/authorize`, which answers "No API key found in
 * request" and broke every sign-in. That happened on the live site. A project
 * URL is an origin and nothing else, so that is what this returns: any path,
 * query or trailing slash is dropped.
 *
 * Something that does not parse as an http(s) URL comes back as '', so the
 * app reads it as not configured and refuses to render the dashboard, rather
 * than calling a malformed address.
 */
export function normalizeSupabaseUrl(raw: string | undefined | null): string {
  const value = raw?.trim()
  if (!value) return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
    return url.origin
  } catch {
    return ''
  }
}

/** For /api/health: whether the configured value needed correcting. Never the value itself. */
export function supabaseUrlShape(raw: string | undefined | null): 'unset' | 'ok' | 'corrected' | 'invalid' {
  const value = raw?.trim()
  if (!value) return 'unset'
  const normalized = normalizeSupabaseUrl(value)
  if (!normalized) return 'invalid'
  return normalized === value ? 'ok' : 'corrected'
}
