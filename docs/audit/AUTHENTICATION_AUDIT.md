# ReviewDot — Authentication Audit

Finding IDs refer to [AUDIT_REPORT.md](AUDIT_REPORT.md).

## Providers actually present

| Provider | In code | Notes |
|---|---|---|
| Supabase Auth, email one-time code | Yes (primary) | `requestEmailCodeAction` → `verifyEmailCodeAction` |
| Google OAuth | Yes | `signInWithGoogleAction`, returns via `/auth/callback` |
| Email and password | Yes | 8-character minimum; reset by email link |
| Resend email OTP | **No** | Not in the code. Supabase sends the codes, through its built-in mailer unless custom SMTP is set in Supabase |
| MSG91 SMS OTP | **No** | Not in the code, and no phone sign-in exists |

The brief lists Resend and MSG91 as existing; they are not. I recommend not adding SMS until there is a concrete need, such as staff without email. Supabase supports phone OTP through Twilio, MessageBird or Vonage, and MSG91 would need a custom SMS hook.

## Requirement checklist

| # | Requirement | Status | Note |
|---|---|---|---|
| 1 | Email OTP registration | Done | A new address becomes an account once the code is entered |
| 2 | Email OTP login | Done | Same flow |
| 3 | Google sign-in | Done | Depends on the Google Cloud consent screen being published for public users |
| 4 | SMS OTP where required | Not built | See above |
| 5 | OTP expiry | Done (Supabase) | Set in Supabase → Auth → Email; default 1 hour, recommend 10 minutes |
| 6 | Resend cooldown | Partial | Supabase enforces 60 seconds between requests per address; the UI shows no countdown |
| 7 | Rate limiting | **Partial (H6)** | Only Supabase's own limits; nothing per IP in the app |
| 8 | CAPTCHA / bot protection | **Missing (H6)** | Recommend Cloudflare Turnstile; Supabase supports it natively |
| 9 | Secure session handling | Done | HttpOnly, Secure, SameSite=Lax cookies via `@supabase/ssr`; authorization on `auth.getUser()` |
| 10 | Logout from all devices | Done | `signOut()` defaults to global scope. There is no "this device only" option; acceptable |
| 11 | Session expiration | Done (Supabase) | JWT 1 hour, refresh-token rotation on. Set an inactivity timeout in Supabase if wanted |
| 12 | Account recovery | Done | Password reset by email; email-code sign-in is itself a recovery path |
| 13 | Optional MFA for admins | **Missing (M5)** | Supabase TOTP; require AAL2 on `/app/admin` |
| 14 | Clear errors | Done | Each Supabase error code maps to plain language (`sign-up-errors.test.ts`, `email-code.test.ts`) |

## "Never" rules

| Rule | Status |
|---|---|
| Store OTP in plaintext | Satisfied: Supabase stores a hash; the app never sees the code except in transit to verify |
| Provider keys in frontend code | Satisfied: only the public anon key and URL are `NEXT_PUBLIC_*`; e2e greps the bundles |
| Trust user-submitted roles | **Violated inside a business (H1)**: an ADMIN can set any role, OWNER included |
| Unauthorized privilege escalation | **Fixed in code by 0021, possibly open in production (C3)** |
| Expose the service-role key | Satisfied: server-only, with a runtime guard |

## Other observations

- **Sign-up enumeration:** the code request returns the same answer whether or not the address exists. Good.
- **Invitation trust:** `app_accept_invite()` matches the caller's `profiles.email`, which is only trustworthy because users can no longer edit it (0021). Another reason C3 matters.
- **Redirect after login:** `safeNextPath()` rejects absolute, protocol-relative and backslash paths.
- **Email templates:** must contain `{{ .Token }}` for a code to appear. Configured in Supabase, not in this repository.

## Fixes proposed

1. Per-IP and per-address durable limits on code requests, sign-up and password reset, e.g. 5 per address per hour and 20 per IP per hour (H6).
2. Turnstile on those three forms, verified on the server; CSP gains `challenges.cloudflare.com` (H6).
3. A UI countdown for resending a code (60 seconds).
4. TOTP enrolment page; `/app/admin` and `app_review_organization()` require `aal2` (M5).
5. Custom SMTP in Supabase, so sign-in emails are not capped project-wide (H6, M9).

Tests to add: unit tests for the limit helpers; e2e for a refused sixth request; a database test that `app_review_organization` refuses `aal1` once MFA is required.
