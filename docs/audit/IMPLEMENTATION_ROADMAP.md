# ReviewDot — Implementation Roadmap

This document is also the *improvement roadmap* requested in the brief.

Ordered by risk removed per day of work. Phases 0 and 1 change the production database or security behaviour, so **each needs your approval before I implement it**. All work happens on branch `claude/admiring-tesla-6oi1pi`. Nothing goes to the default branch or to reviewdot.in without your go-ahead.

Effort is in focused working days and is a rough estimate.

## Phase 0: Stop the bleeding (about 2 days; approval needed)

| # | Work | Findings | Needs from you |
|---|---|---|---|
| 0.1 | Run `reviewdot-update-0020-0021.sql` in production, then the C3 check query | C3 | 5 minutes in the Supabase SQL editor |
| 0.2 | Migration 0022: close anonymous writes and pin rows to their campaign; scan page stops shipping UUIDs | C1 | approval |
| 0.3 | Migration 0022: membership policies (owners manage owners and admins; no self-promotion; invites only) | H1 | approval |
| 0.4 | Remove invented stats and testimonials; mark the dashboard preview "Demo data"; update the e2e test that pins the samples | C2 | approval of the replacement copy |
| 0.5 | `npm audit fix` (in range), remove `react-router-dom` | H5, L5 | — |

Exit criteria: both probes fail, all suites pass, new assertions added, `npm audit` shows 0 critical and 0 high.

## Phase 1: Abuse-proofing (about 3 days)

| # | Work | Findings |
|---|---|---|
| 1.1 | `/api/ai/review` bound to a real journey, quota-metered, rating ≥ 4, 20-second timeout | H3, L3, M6 |
| 1.2 | Trusted-proxy client IP and a second key per path | H4 |
| 1.3 | OTP, sign-up and reset limits; Turnstile (needs Cloudflare keys); resend countdown | H6 |
| 1.4 | `/api/health` trimmed; 404/410 for unknown or archived codes; generic onboarding error | L1, L2 |
| 1.5 | Configure SMTP in Hostinger and in Supabase; send a real test of each email | M9 |

## Phase 2: Charging money (about 6–8 days)

| # | Work | Findings | Needs from you |
|---|---|---|---|
| 2.1 | One pricing config (`src/config/pricing.ts`) driving marketing, Billing and quotas; migration aligning `plans` | H2 | **your final prices and limits** |
| 2.2 | Razorpay Subscriptions: server checkout, signed webhook, idempotency table, `payments` table, invoices via Razorpay | M3 | Razorpay account and keys, GSTIN if invoicing GST |
| 2.3 | Subscription state enforced: trial end and expiry → FREE limits; upgrade, downgrade, cancel | M3 | trial length |
| 2.4 | Webhook tests: bad signature refused, replay ignored, out-of-order events handled | M3 | — |

## Phase 3: Trust and operations (about 5 days)

| # | Work | Findings |
|---|---|---|
| 3.1 | `audit_logs` (append-only) plus triggers on roles, approvals, suspension, destinations, deletions | M2 |
| 3.2 | Super-admin area: organizations list, suspend/restore with confirmation, sign-ups, MRR, AI usage, payment failures | M4 |
| 3.3 | MFA (TOTP) required for platform admins | M5 |
| 3.4 | Workspace and account deletion with a 30-day soft delete; written retention policy | M1 |
| 3.5 | `ANALYST` read-only role | DB audit |

## Phase 4: Product polish (about 6 days)

| # | Work |
|---|---|
| 4.1 | QR Studio: PNG/SVG on every card, ZIP per outlet, print page (table tents, label sheets), expiry dates (M7) |
| 4.2 | Reports: CSV export of feedback and summary; printable PDF report page |
| 4.3 | Dashboard filters for product, QR code and campaign alongside date and outlet; complaint-category chart |
| 4.4 | Toast system and a shared confirm dialog (L6); audit of empty, loading and error states |
| 4.5 | Homepage restructure to the 12 sections in the brief, using only true claims; customer screens in Hindi |
| 4.6 | AI labels in the dashboard ("customer wrote" against "AI draft, customer approved") and token cost tracking |

## Phase 5: Scale proof (about 2 days)

Synthetic 100 organizations / 1,000 outlets / 100,000 feedback rows; `EXPLAIN ANALYZE` on every reporting function; a staging load test of the scan path; indexes only where measured (M8).

## Explicitly not planned

- Rebuilding the app: the architecture is sound.
- MSG91 SMS: no current need. Revisit if staff without email must sign in.
- Changing the AI model: a separate, measured decision.
