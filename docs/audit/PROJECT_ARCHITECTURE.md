# ReviewDot — Project Architecture

As found at commit `3d1195e`, 27 December 2026.

## Stack

| Layer | Technology | Version (package.json) |
|---|---|---|
| Framework | Next.js App Router, server components and server actions | 15.5.26 (upgrade to 15.5.31, see H5) |
| UI | React, Tailwind CSS v4, framer-motion, lucide-react | 18.3 / 4.x / 11 / 0.474 |
| Database and auth | Supabase (Postgres + GoTrue), via `@supabase/ssr` and `@supabase/supabase-js` | 0.12 / 2.117 |
| AI | Anthropic SDK, model `claude-sonnet-5`, server-side only | 0.109 |
| Validation | zod | 4.6.5 (upgrade to 4.6.6+, see H5) |
| Email | nodemailer over SMTP (optional) | 11.1 |
| Client state | zustand (demo mode only) | 5 |
| Tests | Vitest (unit), Playwright (e2e), SQL test files run by psql | 4.1 / 1.61 |
| Hosting | Hostinger Node.js web app, Node 22, deployed from an uploaded zip | — |

`react-router-dom` is installed but unused (L5).

## Repository layout

```
app/                    routes: pages, route handlers, layouts
  (marketing)/          public, crawlable pages: home, product, solutions, pricing, resources, privacy, terms, contact
  app/                  the dashboard (/app/*), force-dynamic, gated by middleware
  r/[code]/             public QR scan page
  join/[token]/         public invitation preview
  api/ai/*              review draft (public), response draft and assistant (signed in)
  api/health            build label and configuration check
  auth/callback         OAuth and email-link return
src/
  app-actions/          server actions: auth, onboarding, workspace, feedback journey, approval
  services/             data access; *.server.ts must never reach the browser
  views/                page bodies (client components)
  components/           shared UI
  lib/                  pure logic: routes, permissions, plans, QR encoder, schemas, site URL
supabase/
  migrations/           0001–0021, applied once each by migrate.sh (checksummed)
  tests/                9 SQL test files, 278 assertions
e2e/                    Playwright smoke suite (25 tests)
middleware.ts           session refresh and /app gate
next.config.mjs         security headers, www → apex redirect
```

## Runtime modes (`src/lib/app-mode.ts`)

- **live:** Supabase is configured and auth is enforced.
- **demo:** `NEXT_PUBLIC_DEMO_MODE=1`, seeded data, no accounts.
- **unconfigured:** the dashboard refuses to render.

A missing variable can only move the app towards refusing to render.

## Request paths

1. **Customer scan:**
   - The customer opens `/r/{public_id}`.
   - `resolveScan()` (service role) loads campaign, outlet, organization and destinations. It refuses paused, archived, suspended or unapproved businesses.
   - `ReviewFlow` steps through rating, tags, comment, then an optional AI draft, then the review links.
   - Every step is a server action in `src/app-actions/feedback.ts`. Each one re-resolves the campaign from `public_id` and writes with the service role.
2. **Business user:**
   - `middleware.ts` refreshes the session and gates `/app/*` and `/onboarding`.
   - Server components call `getWorkspaceSession()`, which authorizes on `auth.getUser()`.
   - They read through `DashboardRepo`, using `serverClient()` with the user's JWT, so RLS applies.
   - Writes are server actions on the same client.
3. **Platform admin:**
   - `/app/admin` is a server component that returns `notFound()` unless `profiles.is_platform_admin`.
   - Decisions go through `app_review_organization()` (security definer), which checks the flag again.

## Data model (main tables)

| Table | Purpose |
|---|---|
| `organizations` | A business. Holds `approval_status`, `is_suspended` and the `review_writer` settings |
| `organization_members` | A user's role in an organization: `OWNER`, `ADMIN`, `REGIONAL_MANAGER`, `OUTLET_MANAGER` or `STAFF` |
| `team_assignments` | Which outlets a scoped role may see |
| `profiles` | One row per auth user; `is_platform_admin` is set by hand |
| `outlets`, `products` | Locations and items; carry the Google/Zomato/etc. review links |
| `qr_campaigns` | A QR code: `public_id` (secret), `reference_code` (label), type, placement, status |
| `qr_scans`, `customer_sessions` | The customer journey |
| `customer_feedback` | Rating, tags, comment, triage status |
| `ai_review_drafts`, `review_events` | Drafts, approvals and destination click-throughs |
| `review_responses`, `product_mentions` | Replies and product tagging |
| `plans`, `subscriptions`, `usage_counters` | Plan catalogue, an organization's plan, metered AI usage |
| `organization_invites` | Invitation tokens |
| `rate_limits` | Durable rate-limit counters (security definer access only) |
| `analytics_events`, `notifications` | Product analytics; notifications (not yet used by the UI) |

Reporting is done in SQL: `security invoker` functions in 0006, 0007, 0009, 0014–0016, so RLS authorizes every figure.

## Authentication

Supabase Auth offers three ways in:
- emailed one-time code (primary);
- Google OAuth;
- email and password.

The OTP is generated, hashed, expired and verified by Supabase. A profile row is created by an `auth.users` trigger. The first organization is created through `app_create_organization()`, because `organizations` has no insert policy. Details in [AUTHENTICATION_AUDIT.md](AUTHENTICATION_AUDIT.md).

## Environment variables (names only)

| Name | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | build and runtime | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | build and runtime | public anon key (RLS applies) |
| `SUPABASE_SERVICE_ROLE_KEY` | server only | scan path and background work |
| `NEXT_PUBLIC_SITE_URL` | build and runtime | canonical origin for redirects and email links |
| `VISITOR_SALT` | server only | daily-rotating visitor hash |
| `ANTHROPIC_API_KEY` | server only | AI drafts; without it a local writer answers |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `ADMIN_NOTIFY_EMAIL` | server only | optional email alerts |
| `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_CONTACT_WHATSAPP` | build | contact details on the legal pages |
| `NEXT_PUBLIC_DEMO_MODE` | build | demo deployments only |
| `DATABASE_URL` | operator machine only | `npm run db:migrate` and `db:test` |

At audit time, production had the first six set; no `SMTP_*` or contact variables are set.

## Deployment

- **Production:**
  - Hostinger → Websites → Deployments, app type `next`, Node 22, `npm install && npm run build && npm start`.
  - Source: an uploaded archive. Git auto-deploy is **off**.
- **CI:** GitHub Actions runs `verify` (lint → unit → build → e2e) on every branch. It does not deploy.
- **Database changes:** applied by hand in the Supabase SQL editor, or with `npm run db:migrate`. They must be applied **before** code that depends on them is deployed.
