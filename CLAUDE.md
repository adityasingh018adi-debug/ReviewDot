# ReviewDot — working notes for Claude

AI customer review and feedback platform.
Next.js 15 (App Router) · React 18 · TypeScript · Tailwind v4 · Supabase · Vitest · Playwright.

## Architecture

- `app/` route handlers and pages; `src/views/` holds the page bodies (client
  components), `src/components/` the shared UI. **Never create `src/pages/`** —
  Next treats it as the legacy Pages Router and the build fails.
- Server-only code is separated by filename, not by discipline:
  `ai-review.server.ts` and `serviceClient()` throw if they ever run in a
  browser. A client component importing them pulls the Anthropic SDK into the
  bundle, which is how the key would leak. An e2e test greps every client
  bundle for `anthropic` and `sk-ant` to keep that honest.
- AI runs behind `/api/ai/*`. The browser never holds a model key.
- Tenant isolation lives in Postgres (`supabase/migrations/0002_rls.sql`), not
  in queries. `src/lib/permissions.ts` mirrors it for the UI only.

## Auth and modes

- `src/lib/app-mode.ts` decides how a deployment runs: **live** (Supabase
  configured, auth enforced), **demo** (`NEXT_PUBLIC_DEMO_MODE=1`, seeded data,
  no accounts), **unconfigured** (refuses to render the dashboard). A *missing*
  variable can only move towards refusing — never towards an open dashboard —
  and `live` always beats a stray demo flag. Don't add a fallback that reverses
  this.
- `NEXT_PUBLIC_*` is inlined at build time, so demo mode must be set for the
  **build**, not just `next start`. Playwright's `webServer` does both.
- Two server clients, and the difference is the whole point:
  `serverClient()` carries the user's JWT so RLS applies — use it for anything a
  signed-in user does; `serviceClient()` bypasses RLS and is for the anonymous
  scan path (`/r/{code}`) and background jobs only.
- `middleware.ts` gates `/app/*` and `/onboarding`. The path rules live in
  `src/lib/routes.ts` so they can be unit-tested; `/r/{code}` stays public
  because customers scanning a code have no account.
- **The matcher is deliberately narrow** — the gated paths plus the three
  signed-out-only screens, and nothing else. `getUser()` renews the token, and
  Supabase rotates the refresh token when it does; running middleware on every
  request lets a page load, its prefetches and its API calls all present the
  same refresh token inside the expiry window, and the ones that lose that race
  are told the token was already used, which clears the session. Nothing outside
  the matcher needs it: marketing pages never read a session, `/r/{code}` is for
  people with no account, and the API routes that require one call
  `getWorkspaceSession()` themselves. `middleware-matcher.test.ts` fails if a
  rule is added to `routes.ts` without a matcher entry to run it.
- Sign-in leads with an **emailed one-time code** (`requestEmailCodeAction` →
  `verifyEmailCodeAction`); Google and password stay available. A new address
  gets an account, and entering the code proves ownership — which
  `app_accept_invite()` relies on, since it trusts `profiles.email`. Don't add a
  path that creates confirmed accounts server-side without that proof. The
  Supabase email templates must contain `{{ .Token }}` for a code to appear.
- Authorize on `auth.getUser()`, never `getSession()` — the latter only decodes
  a cookie the client can write.
- `profiles` is filled by an `on auth.users` trigger and onboarding goes through
  `app_create_organization()` (both in `0004_auth.sql`). `organizations` has no
  insert policy on purpose; that function is the only way in.
- **New businesses wait for approval** (`0021_business_approval.sql`). A
  trigger marks an organization created by a signed-in non-admin `pending`;
  until a platform admin approves it (`app_review_organization()`, from
  `/app/admin`), triggers refuse further outlets, QR codes and products, and
  `app_campaign_is_live()` keeps its codes from collecting anything. The
  dashboard shows `AwaitingApproval` instead — an explanation, not the gate.
  Seeds and fixtures run without `auth.uid()` and stay approved. Platform admin
  is `profiles.is_platform_admin`, set by hand in SQL.
- **Email** (`src/services/mail.server.ts`, `notifications.server.ts`) goes over
  SMTP and is optional: unset `SMTP_*` sends nothing and breaks nothing. Three
  events send it — a new business (to platform admins), the approval decision
  (to its owners), and 1–3★ feedback (to owners/admins, capped at 20 an hour per
  business). All run in `after()`, so a customer or sign-up never waits on mail,
  and a failure logs a recipient count, never an address or body.
- **The public key writes nothing** (0022). The scan journey's rows are written only by the server
  with the service role; `app_pin_to_campaign()` sets their `organization_id`/`outlet_id` from the
  campaign whatever was sent, and the scan page's client code gets `PublicScanContext` (names and
  links, no ids). Memberships change only through `app_guard_membership()`: owners manage owners
  and admins, admins manage the roles below, nobody raises their own role, the last owner stays;
  members are added only by invitation, and only owners invite owners or admins.
  `src/lib/permissions.ts` (`assignableRoles`, `canRemoveMember`, `invitableRoles`) mirrors it.
- `profiles` and `organizations` updates are **column-granted** (0021):
  `is_platform_admin`, `email` (which `app_accept_invite()` trusts),
  `approval_status`, `is_suspended`, slug and short code are never the user's
  to write. A new editable column needs its own `grant update (...)`, and test
  files that grant themselves broad access must narrow these again.
- A *second* person joins through an invitation, not through onboarding
  (`0012_team.sql`). `app_accept_invite()` matches the token against the
  caller's own `profiles.email`, so the link is safe to send over chat — the
  address in the request is never what authorizes the join. `/join/{token}` is
  public because the invitee usually has no account yet; it shows only what
  `app_invite_preview()` returns. There is no mail integration, so Settings
  surfaces the link to be sent by hand.
- Which workspace the dashboard shows is a cookie (`ACTIVE_ORG_COOKIE`), matched
  against the memberships RLS returned. Someone who signed up and was then
  invited elsewhere belongs to two, and `memberships[0]` always stranded them in
  the older one.
- Dashboard routes are `force-dynamic`. They render per user, and their figures
  are relative to today — prerendered HTML stops matching the client the moment
  the date rolls over, which makes React discard the whole server tree.
- Migrations are tracked in `schema_migrations` with a checksum. Never edit one
  that has run — the runner will refuse it. Write a new one.
- **Table privileges are granted explicitly** (`0019_table_grants.sql`), never
  left to Supabase's default privileges. reviewdot.in's project has those off,
  and with no grant every dashboard page failed with "permission denied for
  table organization_members" before RLS was even consulted. A new table grants
  its own access in the migration that creates it. The `supabase/tests` files
  grant themselves broad access at the top; `grants_test.sql` deliberately
  doesn't, so it is the one that notices a missing grant.
- Row level security cannot restrict columns. Where a policy needs to allow
  updating some fields and not others (feedback triage), that is a column
  `GRANT`, not a policy.
- Scan codes come from `generatePublicId()` — crypto-random, 10 chars. Never
  `Math.random()`, and never derived from anything readable. The printed
  `RD-LL-TH-T04` reference is a label only and is never used for lookups.

## The customer flow

- `src/app-actions/feedback.ts` records the whole journey: scan → session →
  feedback → draft → approval → destination click. Every action takes the
  `public_id` from the URL and **re-resolves the campaign server-side**; it never
  accepts an organization or outlet from the caller. Ids the client carries
  between steps are each checked against that campaign before use.
- `source_text` on a draft is read from the feedback row, never from the
  payload — it is the provenance of the whole thing. `edited_by_customer` is
  derived by comparing against the stored draft, for the same reason.
- `destination_url` on a review event comes from the outlet's configured
  destinations, not from the request.
- **Review writer** (`src/lib/review-writer.ts`, `organizations.review_writer`,
  0020): the business chooses whether customers write the review themselves, get
  an AI draft, or pick. AI drafts come in 20 moods × 3 lengths × English,
  Hinglish or Hindi. A mood is **style only**: none may imply a fact (family,
  celebration, regular), and `groundingIssues` checks every draft whatever the
  mood. The stored value always goes through `parseWriterSettings`; the scan
  page and Settings fall back to defaults if the column is missing (42703), so
  code that ships before 0020 is applied degrades instead of 404ing every scan.
- 1–3★ customers go to the team first and get no AI draft, but the thank-you
  screen still offers the same public review links. Taking that offer away is
  review gating (Google policy, FTC 16 CFR 465) — e2e pins it.
- The demo dataset is built once per process; `keepDemoCurrent()` (called by
  `DemoDashboardRepo`) moves it to today. Without it a server that has been up
  for weeks shows 0 scans in every recent window.
- Writes in this path never break the customer: they fail quietly, but through
  `attempt()` in `src/lib/observability.ts`, which records one line of
  structured JSON first. Ids and counts only — never a comment, name, email or
  phone, which must not outlive the row in a log file.
- `visitor_hash` is `HMAC(VISITOR_SALT + UTC date, ip + user agent)`. The
  address is an input, never stored, and the daily rotation stops a device being
  followed across days. Without `VISITOR_SALT` it stays null rather than being
  faked.
- Rate limits are **durable** (`src/services/rate-limit.server.ts` →
  `app_rate_limit`). Counting happens in Postgres, so it survives a restart and
  covers every instance; the in-memory limiter is only the fallback when the
  database is unreachable or unconfigured. The scan limit is deliberately
  generous — a whole café shares one address — and when it trips the page still
  renders; only the telemetry write is dropped.

## Deploy pipeline

Live site: **reviewdot.in**, hosted on Hostinger as a **Node.js app deployment** (hPanel → Websites →
Deployments), not as static files in `public_html/`.

- This is a Next.js app with middleware, server actions and dynamic routes. There is no static
  bundle: it needs a Node process. The hosting deployment's `Framework: Next.js` setting matches the
  repo directly — `npm install && npm run build && npm start`. Zip the repository (without
  `node_modules` and `.next`) for hPanel → Deployments, or point that deployment at this repo.
- **CI does not deploy.** The `deploy` job FTP-uploaded `dist/` to `public_html/`; that worked while
  this was a Vite SPA and broke the moment it became a Next.js app, because `next build` writes
  `.next/` and there is no `dist/` to upload. It was removed rather than repointed — FTP cannot start
  a Node process, so no destination would have made it work. Run 39 on the default branch is the
  failure that proved it: `ENOENT: no such file or directory, scandir './dist/'`.
- CI runs `verify` on every branch: lint → unit tests → type-checked build → Playwright e2e.
- **Apply outstanding migrations before the new code serves traffic** (`npm run db:migrate` with
  `DATABASE_URL`). Deploying code that calls a function the database does not have yet breaks the
  pages that call it.
- The **default branch** is `claude/premium-ai-review-saas-vy8lou`. Feature work happens on
  `claude/amazing-rubin-enoruh`, then merges into it.
- FTP credentials still live in repo secrets (`FTP_HOST`, `FTP_USERNAME`, `FTP_PASSWORD`) and are now
  unused. They are never needed locally and must never be printed or committed.
- After any deploy, confirm the live site actually changed before reporting it as shipped. A green CI
  run is not evidence of that and never was.

### To ship a change

```bash
npm run lint && npm test && npm run build && npm run test:e2e   # all four must pass
git commit -am "…"
git push -u origin claude/amazing-rubin-enoruh                   # feature branch
git push origin HEAD:claude/premium-ai-review-saas-vy8lou        # merges it
```

That push runs CI. It does **not** reach reviewdot.in — the deployment in hPanel does, and pushing
only ships automatically if that deployment is connected to this repo. Deploying replaces the live
site, so confirm with the user before pushing to the default branch unless they have just asked for a
deploy.

## Conventions

- Routing is path-based (`/app`, `/r/{public_id}`) and server-rendered; marketing pages must stay
  crawlable, so keep their copy in server components rather than behind client-only rendering.
- `import.meta.env` is a Vite API and does not exist here — read `process.env.NEXT_PUBLIC_*`.
- Dashboard pages are **server components**. They resolve a scope from the query
  string, ask `DashboardRepo` for it, and pass the result to a presentational
  view. Never fetch or aggregate in a client component.
- Aggregation happens in Postgres (`0006_reporting.sql`), never in the browser.
  Nothing should fetch rows in order to count them.
- Those reporting functions are `security invoker` on purpose. A `security
  definer` one would hand any authenticated user every organization's numbers.
  They take `p_org`, but RLS is what authorizes the read — asking for another
  organization returns zeroes, and `reporting_test.sql` pins that.
- Lists page by **keyset** (`created_at, id`), never offset: feedback only ever
  grows at the front, so an offset repeats or skips rows between pages.
- The dashboard scope lives in the URL (`?range=&outlet=`), because the server
  has to read it before it renders. The client store still holds it in demo mode
  only.
- Dashboard **writes** are server actions using `serverClient()`, so the write
  policies enforce who may do what. Using `serviceClient()` there would work and
  would silently remove that. `organization_id` always comes from the session,
  never from the form.
- `src/lib/permissions.ts` and the write policies must agree. When they don't,
  the UI offers a button the database refuses with nothing to explain it — fix
  both sides deliberately (see `0008_role_alignment.sql`), don't just change
  one.
- Every dashboard page reads the database in live mode. Demo mode still runs on
  `src/lib/metrics.ts` through `DemoDashboardRepo`, so the reference figures
  stay exact — that is the only thing `src/lib/data.ts` and the seeded views are
  still for.
- Review **channels** show click-throughs — customers sent to a platform
  (`app_channel_breakdown`, 0014). Never present them as that platform's review
  count: no platform reports a posting back, so such a figure would be invented.
  `configured` separates "nobody went" from "never set up".
- **Every dashboard page renders one view in both modes.** Demo differs only in
  which repository answers — `DemoDashboardRepo` still computes through
  `metrics.ts`, so the seeded reference figures stay exact. There are no
  demo-only page views left; don't add one. A second copy is how a real account
  ends up with a poorer screen than the demo, which is exactly what happened
  before and took three passes to notice.
- Demo reviews derive a destination from the review's own id
  (`demoDestination`), split in the same proportions the demo channel cards
  report, so the platform tabs and the list under them agree. On a real
  workspace that comes from `review_events` and is not derived at all.
- A product's own distribution and tag panels pass `productId` into
  `ratingDistribution` and `tags` (0016), so they describe the product rather
  than the page of rows fetched. Tags are split into liked/raised by the
  **rating of the feedback they appeared in**, never by the word: "Portion Size"
  is praise at five stars and a complaint at two.
- Insight cards are **computed, not generated** (`src/services/insights.ts`).
  Every card states a figure that came out of the database, and a card only
  appears when there is enough behind it to mean something. A model writing
  findings about a business's own customers would be inventing them.
- `/api/ai/assistant` builds its context **server-side** from the caller's own
  rows and requires a session. It used to take a `context` object from the
  request body and interpolate it into the system prompt, unauthenticated.
  Never reintroduce a path where client text reaches a system prompt.
- `/api/ai/review` stays public because customers scanning a code have no
  account — but a customer's draft is **bound to the journey**
  (`review-journey.server.ts`): a live code, the scan session that page view
  opened (same campaign, under 3 hours old), a 4–5★ rating, and room in the
  business's AI allowance (`checkQuotaForCampaign`, service role — through the
  anonymous client the plan and meter are invisible and the check always passed).
  Prompt names come from the campaign. Without a code it is the /product demo:
  6 an hour per address, 300 a day site-wide. `/api/ai/response` and
  `/api/ai/assistant` require a session and are rate limited per user. Every
  Claude call has a timeout (20s for a waiting customer, no retry).
- `clientIp()` reads `x-forwarded-for` from the **right**, `TRUSTED_PROXY_HOPS`
  entries in (default 1). The left end is whatever the client sent.
- Sign-in paths are limited per address **and** per hashed email
  (`auth-limits.server.ts`), so one script cannot spend the project's mail quota
  and lock everyone out, and no inbox can be flooded with codes.
- `/api/health` says only build, mode, `ready` and `forwardedHops`. Unknown and
  retired scan codes answer 404 (`app/r/[code]/not-found.tsx`); paused stays 200.
- API route payloads parse through `src/lib/schemas.ts` (zod). Server actions
  take flat form data through their own `field()` helper — wrapping that in a
  schema would be ceremony. Nested payloads get a schema because nested is where
  hand-rolled parsing quietly stops checking.
- Plan limits are enforced (`src/services/quota.server.ts`). Live totals
  (outlets, campaigns, members, products) are counted at check time so deleting
  something frees the allowance; only consumables (AI drafts) are metered into
  `usage_counters`, atomically via `app_record_usage`. A quota check that errors
  allows the action — a commercial limit is not a security boundary, unlike the
  policies, which are never bypassed on error.
- `next.config.mjs` ships a CSP. It cannot lock down inline script without a
  per-request nonce, which would make the marketing pages dynamic; it does close
  everything around it. Don't add a third-party script origin without revisiting
  it.
- Lint runs during `npm run build`. Don't set `eslint.ignoreDuringBuilds` back
  to true — a local build that skips lint is a build that disagrees with CI.
- The 30-day demo window reproduces the product's reference figures exactly (1,248 scans, 326 reviews,
  4.7★, 26.1%, and the product table). `src/lib/data.test.ts` asserts them — if a change moves those
  numbers, that is a bug in the change, not the test.
- **Marketing copy states only what is true today.** No invented counters, review totals or
  testimonials (removed after the 2026-12 audit, finding C2); demo figures carry a "Demo data"
  label. `makes no claim it cannot back up` in e2e pins it.
- QR codes render dark-on-light in both themes; inverted codes fail on many phone scanners.
- Chart colours come from the validated tokens in `src/index.css` (`--color-chart-*`, `--color-rank-*`).
  New series use the next token, never an ad-hoc hex.

## Commands

```bash
npm run dev        # next dev
npm run build      # next build
npm start          # next start
npm run lint
npm test           # Vitest
npm run test:e2e   # Playwright (builds and starts the app itself)
npm run db:migrate # apply outstanding migrations (tracked, once each)
npm run db:test    # 308 database checks: isolation, auth, policy, flow, reporting, limits, team, channels, grants
```
