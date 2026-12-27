# ReviewDot — Security Report

Tested against OWASP ASVS 4.0 principles, 27 December 2026. Finding IDs refer to [AUDIT_REPORT.md](AUDIT_REPORT.md), where each has its full write-up: severity, affected file, explanation, impact, fix and verification.

**Bottom line.** The architecture is sound: tenant isolation sits in Postgres, secrets stay on the server, and redirects are validated. But the grant and policy layer has **two exploitable holes** that the 278 existing database tests do not cover (C1, H1), and possibly a third in production (C3). They are the first thing to fix.

Nothing destructive was run against production. Both exploits were reproduced on a local Postgres built from the same migrations.

## OWASP checklist

| Area | Result | Evidence | Finding |
|---|---|---|---|
| Broken access control: tenant isolation (reads) | **Pass** | `rls_test`, `policy_test` and `reporting_test` with two organizations; RLS enabled on all 22 tables | — |
| Broken access control: anonymous writes | **Fail** | `probes/anon_direct_insert.sql`: 502 rows, 1 cross-tenant | C1 |
| Broken access control: role escalation inside a business | **Fail** | `probes/admin_takeover.sql`: ADMIN became OWNER, removed the owner | H1 |
| Privilege escalation to platform admin | Fixed in code (0021); **unverified in production** | `grants_test.sql` asserts the column grants | C3 |
| IDOR | Pass for dashboard reads and writes (RLS + `organization_id` from the session) | `policy_test.sql` | — |
| IDOR on the scan path | Partial | Client-carried ids are checked against the campaign (`belongsToCampaign`), but internal UUIDs are exposed in HTML and usable via REST | C1 |
| SQL injection | Pass | All access goes through PostgREST, the supabase-js builder or parameterised `rpc`; no string-built SQL in app code | — |
| XSS | Pass, with caveat | No HTML sink: `dangerouslySetInnerHTML` is used twice, on a constant and on `JSON.stringify` of a constant. React escapes everything else. The CSP allows inline script | L4 |
| CSRF | Pass | Server actions are POST with Next's origin check; the cookies' `SameSite=Lax` (Supabase default) | — |
| SSRF | Pass | The server fetches no user-supplied URL. Review destinations are only links shown to the customer | — |
| Open redirect | Pass | `safeNextPath()` (unit-tested); destinations come from configuration and must be `http(s)` | — |
| Authentication weaknesses | **Partial** | OTP handled by Supabase (hashed, expiring); no app-side request limit or CAPTCHA; no MFA | H6, M5 |
| Session security | Pass | `auth.getUser()` used for every authorization (never `getSession()`); middleware narrowed to avoid refresh-token races; sign-out is global | — |
| Insecure file upload | N/A | No uploads exist (`logo_url` is a URL field) | — |
| Secret leakage | Pass | Server-only guards; e2e greps client bundles; live `.map` files return 404; env values never logged | — |
| Rate-limit bypass | **Fail** | `clientIp()` trusts the left-most `X-Forwarded-For` | H4 |
| Webhook forgery and replay | N/A | No webhooks exist yet. The plan in M3 requires HMAC verification and an idempotency table | M3 |
| Excessive data exposure | **Partial** | Scan page ships internal ids; `/api/health` lists which secrets exist | C1, L1 |
| Cost abuse | **Fail** | Public AI endpoint unmetered | H3 |
| Dependency vulnerabilities | **Fail** | 1 critical, 6 high (`npm audit --omit=dev`) | H5 |
| Logging of sensitive data | Pass | `reportError`/`attempt` log ids and counts only; mail failures log a recipient count | — |
| Error leakage | Pass, with one exception | User-facing errors are generic; `onboarding.ts` returns the raw database message for unexpected errors | see note |

Note: `createWorkspaceAction` returns `error.message` from Postgres for anything other than `23505`. Low risk, since the message comes from our own functions, but replace it with a generic message plus `reportError`.

## Security headers (live, reviewdot.in)

| Header | Value | Verdict |
|---|---|---|
| Content-Security-Policy | `default-src 'self'`; script/style `'self' 'unsafe-inline'`; `connect-src` self + Supabase; `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'` | Good; inline script is a documented trade-off |
| Strict-Transport-Security | `max-age=63072000; includeSubDomains` | Good (no preload, deliberately) |
| X-Content-Type-Options | `nosniff` | Good |
| Referrer-Policy | `strict-origin-when-cross-origin` | Good |
| X-Frame-Options | `DENY` | Good |
| Permissions-Policy | camera, mic, geolocation, payment off | Good |

Observation: the CDN (`server: hcdn`) adds a second CSP header, `upgrade-insecure-requests`. Two CSP headers are intersected by browsers, so this is harmless.

## Priority fixes (needs your approval: they change the production database)

1. **0022: close anonymous writes (C1).**
   - Revoke `INSERT` on `customer_feedback`, `qr_scans` and `customer_sessions` from `anon` and `authenticated`, and drop the `*_public_insert` policies.
   - Add a trigger pinning `organization_id` and `outlet_id` to the campaign.
   - Stop serialising internal ids into the scan page.
2. **0022: membership policy (H1).** Owners alone manage owners and admins, nobody raises their own role, and inserts happen only through the invite function.
3. **Apply 0020–0021 in production now (C3).** The script has already been sent to you; it is additive.
4. **Dependencies (H5).** In-range upgrades only.
5. **AI endpoint and IP handling (H3, H4)**, then **OTP limits and Turnstile (H6)**.

Each comes with new database or unit tests that fail before the fix and pass after it. The two probes become permanent regression tests.
