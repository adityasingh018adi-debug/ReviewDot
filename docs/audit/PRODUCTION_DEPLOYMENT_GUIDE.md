# ReviewDot — Production Deployment Guide

reviewdot.in runs as a **Hostinger Node.js web app** (hPanel → Websites → Deployments). It is not static files. Database changes are applied in the **Supabase SQL editor**. CI never deploys.

## Golden rules

1. **Database first, code second.** Apply a release's SQL before uploading the code that needs it. The SQL in this project is additive and safe to run on the old code; the reverse is not true.
2. **Never run test or probe scripts against production.** `supabase/tests/*` and `docs/audit/probes/*` are for local or staging databases only.
3. **Back up before every migration:** Supabase → Database → Backups. Confirm the last daily backup exists, or take a manual one on the Pro plan.
4. **Verify the live site actually changed** (`/api/health` build label) before calling a release shipped.

## Release steps

### 1. Prepare (on the branch)

```bash
npm ci
npm run lint && npm test && npm run build
npx playwright test --trace off
DATABASE_URL=<local or staging> npm run db:migrate && DATABASE_URL=<local or staging> npm run db:test
```

All must pass. Bump `BUILD_LABEL` in `src/lib/build-info.ts`.

### 2. Database (production)

1. Supabase → SQL Editor → New query.
2. Paste the release's migration files in order (for example `0022_…sql`). Each is tracked by name, and re-running an applied one is refused by the runner.
3. Run the release's verification query (each migration's header names one).

### 3. Environment variables (Hostinger)

hPanel → Websites → reviewdot.in → Deployments → Environment variables. Type values directly into hPanel; never paste them into chat, tickets or the repository.

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | build-time: a change needs a rebuild |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | server only |
| `NEXT_PUBLIC_SITE_URL` | yes | `https://reviewdot.in` |
| `VISITOR_SALT` | yes | long random string; keep it stable |
| `ANTHROPIC_API_KEY` | for AI drafts | |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | for email alerts | Hostinger mailbox: `smtp.hostinger.com`, `465` |
| `ADMIN_NOTIFY_EMAIL` | optional | extra recipients for new-business alerts |
| `NEXT_PUBLIC_CONTACT_EMAIL` | recommended | shown on the legal pages; build-time |

Later phases add: `TURNSTILE_SECRET_KEY` and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (Phase 1); `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` (Phase 2).

### 4. Code

1. On the branch: `git archive --format=zip -o reviewdot.zip HEAD`. This excludes `node_modules` and `.next`.
2. hPanel → Deployments → Upload → `reviewdot.zip`. Settings: framework Next.js, Node 22, build `npm run build`, output `.next`.
3. Wait for the build to show **Completed**. On failure, read the build log there.

### 5. Verify

- `https://reviewdot.in/api/health` shows the new build label and `"mode":"live"`.
- Sign in with an email code, open the dashboard, open one real QR code on a phone.
- For releases touching security, re-run the release's verification query.

### 6. Roll back

- **Code:** upload the previous zip (keep the last three).
- **Database:** migrations are additive. For 0022, the down-script in its header restores the old policies, which reopens the hole, so use it only if the site is broken. Otherwise restore the pre-release backup.

## Supabase settings to check once

- Auth → Email templates contain `{{ .Token }}` (Magic Link and Confirm signup).
- Auth → SMTP set to the Hostinger mailbox, so the default email cap does not lock out sign-ins.
- Auth → OTP expiry 600 seconds; refresh-token rotation on.
- Auth → URL configuration: site URL `https://reviewdot.in`; redirect allow-list `https://reviewdot.in/auth/callback`.
- Database → Backups: daily backups on; restore tested once.
- Auth → Providers → Google: consent screen published (otherwise only test users can sign in).
