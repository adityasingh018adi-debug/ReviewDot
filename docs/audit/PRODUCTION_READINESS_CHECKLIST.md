# ReviewDot — Production Readiness Checklist

Status as of this audit (27 December 2026). ✅ done and verified · ⚠️ partial or unverified · ❌ missing or failing.

## Security

- 🟡 Anonymous direct writes closed (C1) — fixed in code and migration 0022; ✅ once 0022 runs in production
- 🟡 Business admins cannot take over ownership (H1) — fixed in 0022 + Team page; ✅ once 0022 runs in production
- ⚠️ Users cannot make themselves platform admin: in code yes, production unverified (C3)
- ✅ RLS on every table, tenant isolation tested with two organizations
- ✅ Secrets server-only; bundle check in e2e; no public source maps
- ✅ Security headers (CSP, HSTS, nosniff, Referrer-Policy, frame denial)
- ✅ No critical or high dependency advisories (H5) — `npm audit`: 0 of any severity (Phase 0)
- ❌ Rate limits not spoofable (H4)
- ❌ AI endpoint bound and metered (H3)
- ❌ Bot protection on auth forms (H6)
- ❌ MFA for platform admins (M5)
- ❌ Audit log (M2)

## Product honesty and legal

- 🟡 No fabricated statistics or testimonials (C2) — removed in code; ✅ once deployed
- ❌ One consistent price list; no unbuilt features advertised (H2)
- ✅ Privacy Policy, Terms, Contact pages
- ⚠️ Legal pages reviewed by a lawyer; jurisdiction confirmed
- ❌ Account and data deletion as promised in the Privacy Policy (M1)
- ✅ No review gating: every customer is offered the public review links

## Commercial

- ❌ Payment provider and verified webhooks (M3)
- ❌ Subscription expiry enforced (M3)
- ⚠️ Plan limits enforced, but against prices that differ from the website (H2)
- ✅ New businesses approved by a platform admin before going live

## Operations

- ⚠️ Latest code deployed (live is `review-writer`, two releases behind)
- ⚠️ Migrations 0020–0021 applied in production (unconfirmed)
- ❌ SMTP configured, in Hostinger and in Supabase (M9)
- ⚠️ Backups confirmed and a restore tested
- ❌ Uptime monitoring on `/api/health` (UptimeRobot or similar)
- ✅ Structured, PII-free error logs (Hostinger captures stdout)
- ✅ CI verifies every branch (lint, unit, build, e2e)

## Quality

- ✅ 304 unit, 278 database and 25 e2e tests passing
- ❌ Load and volume tests at the requested scale (M8)
- ⚠️ Every printed QR code checked (needs the active-code list)
- ⚠️ Mobile layout: e2e runs a phone viewport for the scan flow; the dashboard has no mobile assertions

**Ready to sell when:** every ❌ under Security and Product honesty is ✅, and Payments is done.
