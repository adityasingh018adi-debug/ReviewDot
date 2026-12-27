# ReviewDot — Audit Report

**Date:** 27 December 2026 · **Commit audited:** `3d1195e` (branch `claude/admiring-tesla-6oi1pi`)
**Live site at audit time:** reviewdot.in runs build label `review-writer` (zip upload of 23 Dec), i.e. *older* than the audited commit.

This is the master list. Each domain report (security, database, auth, QR, AI, performance) expands on its own findings and refers back to these IDs.

## How this audit was done

- Read the whole repository: 21 migrations, every route, server action, service and the marketing views.
- Ran every existing test suite (results in [TEST_RESULTS.md](TEST_RESULTS.md)). **All pass**, and that is the first lesson of this audit: two of the findings below are critical, and none of the existing tests catch them.
- Wrote two new probes against a local Postgres built from the migrations ([probes/](probes/)). Both reproduce real vulnerabilities.
- Read-only checks of the live site: response headers, `/api/health`, source-map exposure, the signed-out gate. Read-only checks of the Hostinger deployment: build source and environment variable **names**. No values were read or printed.
- **Nothing destructive was run against production.** No writes to the live database, no load tests on the live site.

## Severity scale

| Severity | Meaning |
|---|---|
| Critical | Exploitable now by an outsider, or a legal exposure, with direct harm to customers' data or the business |
| High | Exploitable by an insider or with modest effort, or breaks a commercial promise |
| Medium | A missing control or feature the product promises or needs before charging money |
| Low | Hardening, hygiene, polish |

## Summary

| ID | Severity | Finding | Status |
|---|---|---|---|
| C1 | **Critical** | Anyone can write fake feedback and scans for any business directly to the database, bypassing the website | Reproduced locally |
| C2 | **Critical** | Homepage shows invented statistics and named testimonials presented as real | Verified in code and live |
| C3 | **Critical (conditional)** | Production may still allow any signed-in user to make themselves platform admin | Needs a check in Supabase |
| H1 | High | A business's ADMIN can take ownership of the business and remove the owner | Reproduced locally |
| H2 | High | Four price lists disagree; features advertised that do not exist | Verified in code |
| H3 | High | Public AI endpoint is an unmetered open proxy at your cost | Verified in code |
| H4 | High | IP rate limits trust a header the client can set | Verified in code; Hostinger behaviour unconfirmed |
| H5 | High | Dependencies with known vulnerabilities (Next.js critical advisory) | `npm audit` |
| H6 | High | Sign-in codes have no app-side limit or bot protection; email quota can lock everyone out | Verified in code |
| M1 | Medium | No account deletion or retention process, though the Privacy Policy promises one | Verified in code |
| M2 | Medium | No audit log for admin and role changes | Verified in code |
| M3 | Medium | No payment provider; subscription status and expiry are not enforced | Verified in code |
| M4 | Medium | Super-admin area is approvals only; no suspension UI, metrics or support tools | Verified in code |
| M5 | Medium | No MFA for platform admins | Verified in code |
| M6 | Medium | AI calls have no timeout | Verified in code |
| M7 | Medium | QR Studio gaps: SVG-only download on the live page, no print sheet, no expiry | Verified in code |
| M8 | Medium | No performance or load tests at the requested scale | Verified |
| M9 | Medium | Email alerts not configured in production and never tested against a real mail server | Hostinger env names |
| L1 | Low | `/api/health` publicly lists which secrets are configured and echoes request headers | Live |
| L2 | Low | Unknown scan codes answer HTTP 200 instead of 404 | Live |
| L3 | Low | 1–3★ customers can obtain an AI draft by calling the API directly | Verified in code |
| L4 | Low | CSP allows inline script (documented trade-off) | Live |
| L5 | Low | Unused dependency `react-router-dom` (itself flagged by audit) | `npm ls` |
| L6 | Low | No toast system or shared confirm dialog; destructive actions are inconsistent | Verified in code |

---

## Critical

### C1 — Anonymous, unlimited, cross-tenant writes to feedback, scans and sessions

- **Affected:** `supabase/migrations/0002_rls.sql` lines 159–175 (`scans_public_insert`, `sessions_public_insert`, `feedback_public_insert`); `supabase/migrations/0019_table_grants.sql` line 32 (`grant insert … to anon`); `app/r/[code]/page.tsx` (passes the full `ScanContext`, including `campaignId`, `organizationId` and `outletId`, to a client component, so they are in the page HTML).
- **Technical explanation:**
  - The Supabase anon key is public by design; every visitor's browser has it.
  - The `anon` and `authenticated` roles may `INSERT` into `customer_feedback`, `qr_scans` and `customer_sessions`, and the only policy condition is `app_campaign_is_live(campaign_id)`.
  - Nothing checks that `organization_id` and `outlet_id` belong to that campaign, there is no rate limit at the database, and the rating, tags and comment never pass through the server's validation.
  - The website itself writes these rows with the **service role**, so these grants serve no purpose.
- **Proof** ([probes/anon_direct_insert.sql](probes/anon_direct_insert.sql), local database), as the `anon` role:
  1. One 1★ row inserted into a victim's live campaign.
  2. One row inserted using the attacker's own campaign but labelled with the victim's organization and outlet.
  3. 500 rows inserted in a single statement.
  4. A scan row inserted.

  Result: 502 feedback rows for the victim, 1 of them cross-tenant.
- **Business impact:** any competitor or prankster can bury a business's dashboard in fake 1★ feedback, trigger floods of the new low-rating alert emails, distort every metric the product sells, and corrupt another tenant's data. This undermines the core promise of "genuine feedback".
- **Recommended solution (migration 0022, needs approval):**
  1. Revoke `INSERT` on the three tables from `anon` and `authenticated`, and drop the three `*_public_insert` policies. The site already writes them with the service role.
  2. Add a `BEFORE INSERT` trigger that sets `organization_id` and `outlet_id` from the campaign row, so even the service role cannot write a mislabelled row.
  3. Send the scan page's client component only what it renders (names, destinations, writer settings), never internal UUIDs.
- **Verification:** the probe must fail on every insert. Add the probe as assertions in `supabase/tests/rls_test.sql`. Add an e2e test that the scan page HTML contains no UUID.

### C2 — Fabricated statistics and testimonials on the homepage

- **Affected:** `src/views/marketing/Landing.tsx`:
  - lines 164–169: "10K+ Businesses", "1M+ Customer Reviews", "4.8★", "+62% Increase in Reviews";
  - line 936: "Join 10,000+ businesses using ReviewDot";
  - lines 748–806: three testimonials with personal names under the heading "Real businesses. Real results.", one attributed to "Love & Latte Café".

  A small "Sample testimonials" line at the bottom contradicts the heading rather than fixing it.
- **Technical explanation:** these numbers are not computed from anything. The code comment at line 41 acknowledges they are placeholders.
- **Business impact:**
  - India's Consumer Protection Act 2019 and the CCPA *Guidelines for Prevention of Misleading Advertisements* (2022) treat unsubstantiated claims and fake endorsements as misleading advertising.
  - A product whose pitch is "genuine reviews" loses all credibility the moment a prospect notices.
  - Attributing a quote to a real business without its consent is a separate problem.
- **Recommended solution:**
  - Remove the counters and testimonials.
  - Replace the counters with true, checkable product facts ("Set up in 5 minutes", "Free for one outlet", "Works on any phone, no app").
  - Re-add testimonials only with written consent from real customers.
  - Keep the dashboard preview, with a visible "Demo data" label.
- **Verification:** grep for the strings; an e2e assertion that the homepage contains no "10K+", "1M+" or "10,000+".

### C3 — Production may still allow self-promotion to platform admin

- **Affected:** the production database. `0019_table_grants.sql` granted `UPDATE` on every table to `authenticated`, and the `profiles_self_update` policy lets a user update their own row. The fix (column grants in `0021_business_approval.sql`) is committed, but it is **not known to have been applied**. The live build is older than it.
- **Technical explanation:** with 0019 applied and 0021 not, `update profiles set is_platform_admin = true where id = auth.uid()` succeeds through the public REST API. A platform admin passes `app_is_platform_admin()` in the RLS policies, so they can read every organization's outlets and campaigns. They can also change their own `email`, which `app_accept_invite()` trusts.
- **Business impact:** any signed-in user could read every business's data.
- **Recommended solution:** run `reviewdot-update-0020-0021.sql` in production now. It is additive and safe to rerun.
- **Verification** (run in the Supabase SQL editor; read-only):
  ```sql
  select has_column_privilege('authenticated', 'profiles', 'is_platform_admin', 'UPDATE') as hole_open;
  ```
  It must return `false`. Also check `select email from profiles where is_platform_admin;` lists only you.

## High

### H1 — Business ADMIN can take over the business

- **Affected:** `supabase/migrations/0002_rls.sql` line 115, `members_write … for all using (app_is_org_admin(organization_id))`.
- **Proof** ([probes/admin_takeover.sql](probes/admin_takeover.sql)), signed in as an ADMIN, all three succeeded:
  1. Changed their own role to `OWNER`.
  2. Deleted the real owner's membership.
  3. Inserted an arbitrary user as `OWNER`, without any invitation.
- **Business impact:**
  - A staff member given ADMIN can lock the owner out of their own business.
  - The third step also skips the invite email check that `app_accept_invite()` exists to enforce.
- **Recommended solution:**
  - Split the policy so that rows with role `OWNER` can only be changed by an owner.
  - Only an owner may grant `ADMIN`; nobody may raise their own role; `INSERT` happens only through `app_accept_invite()`.
  - Add `app_transfer_ownership()` for a deliberate hand-over.
  - Mirror this in `src/lib/permissions.ts`.
- **Verification:** the probe fails; new assertions in `team_test.sql`.

### H2 — Four price lists that disagree

- **Affected:**

  | Source | Plans and prices |
  |---|---|
  | `supabase/migrations/0003_plans.sql` (enforced) | Free 1 outlet · Starter ₹999 3 outlets · Growth ₹2,499 10 outlets · Business ₹5,999 50 outlets |
  | `src/lib/plans.ts` | Same as the migration |
  | `src/views/marketing/Pricing.tsx` | Starter **free** 1 outlet · Growth **₹1,499 5 outlets** · Scale ₹3,999 unlimited |
  | `src/views/marketing/Landing.tsx` | Starter **₹999 1 outlet 500 scans/month** · Professional ₹1,999 · Business ₹3,999 |

  The marketing pages also advertise "14-day trial", "API & webhooks", "Multi-brand workspaces", "Priority support" and "Scans/month" limits, none of which exist.
- **Business impact:**
  - A customer who signs up for "Growth, 5 outlets, ₹1,499" gets a product enforcing different limits.
  - Charging against a price the site never showed is a consumer-law problem.
  - Support cost and refunds.
- **Recommended solution:**
  - One `src/config/pricing.ts`, read by the pricing page, the homepage, Billing and the quota checks.
  - A migration that brings the `plans` table into line, plus a unit test that the table and the config agree.
  - **You choose the prices.** This audit does not invent them.
  - Remove claims for unbuilt features, or label them "Coming soon".
- **Verification:** a unit test comparing the config to the seeded plans; e2e that pricing cards render from the config.

### H3 — `/api/ai/review` is an unmetered, unauthenticated AI proxy

- **Affected:** `app/api/ai/review/route.ts`.
- **Technical explanation:**
  - The route accepts free text (`comment`, `businessName`) from anyone.
  - It is not tied to a QR code, campaign or feedback row, and it is not counted against any organization's `ai_drafts_per_month`. Usage is metered only when a draft is *saved*.
  - The only limit is 12 requests per minute per IP, and the IP comes from a header the caller controls (H4).
- **Business impact:** your Anthropic bill can be run up by anyone with a script. It is also an open writing tool that could produce reviews for any business name.
- **Recommended solution:**
  - Require `publicId` and the `feedbackId` from the current journey, and re-resolve the campaign on the server.
  - Take the comment from the stored feedback row, not the request.
  - Refuse ratings of 3 or below (L3), and meter against the organization's quota before calling the model.
  - Add a per-campaign hourly cap.
- **Verification:** unit tests for each refusal; e2e that a direct call without a valid journey gets 400 or 403.

### H4 — Rate limits trust a client-set `X-Forwarded-For`

- **Affected:** `src/lib/rate-limit.ts:85`, `clientIp()`, which takes the **left-most** value. Every IP-keyed limit uses it: scan, feedback, AI review.
- **Technical explanation:** a client can send any `X-Forwarded-For`. Most proxies append the real address on the right rather than replacing the header. Hostinger's behaviour has not been confirmed; that needs a controlled test on a staging deployment.
- **Business impact:** every IP rate limit can be bypassed by changing one header per request.
- **Recommended solution:**
  - Read the right-most hop added by the trusted proxy, with a configurable `TRUSTED_PROXY_HOPS`.
  - Add a second key that isn't spoofable: campaign or session for the scan path, user for the dashboard.
- **Verification:** unit tests; a staging check that two requests with different spoofed headers share one counter.

### H5 — Vulnerable dependencies

- **Affected:** `package.json`. `npm audit --omit=dev` reports 9 issues: 1 critical, 6 high, 2 moderate.
  - `next` 15.5.26: critical, cache poisoning of SSG/ISR in self-hosted apps. 15.5.31 is in range.
  - `zod` < 4.6.6: memory exhaustion on oversized collections.
  - `postcss`, `sharp`, `source-map-js`, `nanoid`, `semver`.
  - `react-router-dom`: unused, and itself vulnerable.
- **Recommended solution:** `npm audit fix` (in-range upgrades only) and `npm uninstall react-router-dom`, then the full test run.
- **Verification:** `npm audit --omit=dev` shows 0 critical and 0 high; all suites pass.

### H6 — Sign-in codes: no app-side limit, no bot protection

- **Affected:** `src/app-actions/auth.ts:239`, `requestEmailCodeAction`, and the sign-up and password-reset actions.
- **Technical explanation:**
  - The OTP itself is handled safely by Supabase: stored hashed, expires, single use, verify attempts limited.
  - The app adds no per-IP or per-address limit on *requesting* codes, and there is no CAPTCHA.
  - Supabase's built-in mailer allows only a few emails per hour **for the whole project**. Until custom SMTP is configured, a script that requests codes for random addresses uses up the quota, and then nobody can sign in. The same script can email-bomb any address.
- **Recommended solution:**
  - Configure SMTP in Supabase.
  - Add durable per-IP and per-address limits (`checkLimit`) on code requests, password resets and sign-ups.
  - Add Cloudflare Turnstile on those three forms. This needs a site key and a CSP change.
  - Show a resend cooldown in the UI.
- **Verification:** unit tests on the limits; e2e that the sixth request in an hour is refused politely.

## Medium

- **M1 — No account deletion or retention.**
  - Nothing deletes a business, a user or old feedback.
  - `/privacy` (added in `3d1195e`) promises deletion within 30 days on request, and the DPDP Act 2023 gives that right.
  - Fix:
    - A "Delete workspace" flow for owners: confirm by typing the name, with a 30-day soft-delete window, then a hard delete through a security-definer function.
    - A "Delete my account" flow.
    - A written retention schedule.
  - Verification: database tests that deletion cascades and that other tenants are untouched.
- **M2 — No audit log.**
  - Approvals, role changes, suspensions, destination changes and deletions leave no trace.
  - Fix: an append-only `audit_logs` table written by triggers and by the security-definer functions. Readable by platform admins and by the organization's owners for their own rows; no update or delete grant for anyone.
- **M3 — No payments; subscription state not enforced.**
  - There is no payment provider in the code. Resend and MSG91, mentioned in the brief, are not present either.
  - `quota.server.ts` uses `plan_code` whatever the `status` or `current_period_end`, so a `canceled` Growth row keeps Growth limits.
  - Fix:
    - Razorpay Subscriptions, with a server-side checkout and a webhook route that verifies the HMAC signature.
    - An idempotency table keyed on the Razorpay event id.
    - A `payments` table, and subscription status driving the effective plan (expired → FREE limits).
  - Needs your Razorpay account and keys.
- **M4 — Super-admin area is approvals only.** No organization list with suspend or restore, no MRR, sign-ups or AI-usage figures, no support inbox. Build on `/app/admin` with server-side checks and audit logging (M2).
- **M5 — No MFA.** Supabase supports TOTP (AAL2). Require it for platform admins: gate `/app/admin` and `app_review_organization()` on `aal2`.
- **M6 — No AI timeout.** `ai-review.server.ts` uses the SDK defaults (10-minute timeout, 2 retries). Set `timeout: 20_000, maxRetries: 1` and fall back to the local writer.
- **M7 — QR Studio gaps.**
  - The live Campaigns page downloads SVG only, although `downloadQRPng` exists in `src/lib/export.ts`.
  - There is no printable PDF or label sheet, no expiry date, and no scan-limit or schedule fields.
  - Details in [QR_SYSTEM_AUDIT.md](QR_SYSTEM_AUDIT.md).
- **M8 — No performance tests.** Indexes for the main paths exist (`customer_feedback (organization_id, created_at desc)` and others) and lists use keyset paging, but nothing has been measured at 100 organizations, 1,000 outlets or 100,000 feedback rows. Plan in [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md).
- **M9 — Email not live.** The production environment has no `SMTP_*` variables (Hostinger, names only), so the approval and low-rating emails send nothing. The SMTP code is unit-tested but has never been sent through a real server.

## Low

- **L1:** `/api/health` publicly reports which secrets are set (booleans) and echoes host headers. Keep the build label and mode; drop the rest, or require a token.
- **L2:** `/r/{unknown}` renders a friendly page with HTTP 200. Return 404 with the same page, so scanners and monitors can tell the difference.
- **L3:** the API will draft a review for a 1–3★ rating. The product rule is "team first, no AI draft". Enforce it on the server (part of H3).
- **L4:** CSP `script-src 'unsafe-inline'`. A deliberate trade-off, documented in `next.config.mjs`. Revisit with nonces only if the marketing pages can become dynamic.
- **L5:** remove `react-router-dom`, a leftover from the Vite era (part of H5).
- **L6:**
  - No toast component: actions report inline, inconsistently.
  - No shared confirm dialog for destructive actions (archive outlet, pause campaign, revoke approval).
  - Add both in `src/components/ui`.

## What is already sound (verified, not assumed)

- **Row level security is enabled on all 22 public tables.** Grants are explicit, and `grants_test.sql` catches a missing one.
- **Tenant isolation:** `rls_test.sql`, `policy_test.sql` and `reporting_test.sql` (278 checks in total) pass with two organizations. Reporting functions return zeroes for another organization.
- **Outlet-level scoping exists:** `app_can_see_outlet()` plus `team_assignments` restrict outlet managers and staff.
- **Secret handling:**
  - The service-role and Anthropic keys are server-only (runtime guards).
  - An e2e test greps every client bundle for `anthropic` and `sk-ant`.
  - Source maps are not public: the live `.map` returns 404.
- **Scan codes** are crypto-random, 10 characters, from `generatePublicId()`. Unknown, paused and archived codes reveal nothing about the business.
- **Redirects:**
  - `safeNextPath()` blocks open redirects after login.
  - Review destinations come from the outlet's configuration, never the request, and must be `http(s)`.
- **Review gating is prevented:** every rating is offered the public review links, and e2e pins it.
- **AI grounding:** drafts are checked by `groundingIssues()` and discarded if they add claims; moods are style-only.
- **Security headers are live:** CSP, HSTS (2 years), `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`, COOP.
- **Sign-out:** `supabase.auth.signOut()` defaults to global scope, so logging out ends the session on all devices.
