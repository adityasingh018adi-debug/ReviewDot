# ReviewDot — Test Results

## Phase 0 (security fixes) — branch `claude/admiring-tesla-6oi1pi`

Run on 27 December 2026 after migration 0022 and the Phase 0 code changes, local database only.

| Suite | Result |
|---|---|
| Lint / type check / build | **pass** |
| Unit (Vitest) | **310 passed** / 310, 44 files (+ `scan-context.test.ts`, team-role mirror tests) |
| End-to-end (Playwright) | **26 passed** / 26 (+ "scan page ships names and links, never internal ids"; the sample-testimonial test became "makes no claim it cannot back up") |
| Database | **308 passed**, 0 failed (+ `membership_test.sql`, 18; campaign-pinning and refusal checks in `rls_test`, `flow_test`, `grants_test`) |
| `npm audit` | **0 vulnerabilities** (production and dev) |
| Probe `anon_direct_insert.sql` | **refused**: `permission denied for table customer_feedback` |
| Probe `admin_takeover.sql` | **refused**: `you cannot raise your own role` |

Three existing database tests asserted the vulnerable behaviour ("anonymous may leave feedback") and were rewritten to assert the opposite. That is why the suite never caught C1.

---

## Baseline (before Phase 0)

Run on 27 December 2026 at commit `3d1195e`, in a clean cloud container (Node 22, Postgres 16 with a Supabase `auth` stand-in, Chromium for Playwright).

## Existing suites

| Suite | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **pass** (0 problems) |
| Type check | `npx tsc --noEmit` | **pass** |
| Unit (Vitest) | `npm test` | **304 passed** / 304, 43 files |
| Production build | `npm run build` (includes lint and types) | **pass** |
| End-to-end (Playwright) | `npx playwright test` | **25 passed** / 25 |
| Database (psql) | `npm run db:test` | **278 assertions passed**, 0 failed |

Database assertions per file:

| File | Assertions | File | Assertions |
|---|---|---|---|
| `auth_test` | 32 | `policy_test` | 36 |
| `channels_test` | 9 | `reporting_test` | 50 |
| `flow_test` | 22 | `rls_test` | 20 |
| `grants_test` | 34 | `team_test` | 17 |
| `limits_test` | 20 | | |

## New probes written for this audit

| Probe | Result | Meaning |
|---|---|---|
| `probes/anon_direct_insert.sql` | **Vulnerable**: the anon role inserted 502 feedback rows (one cross-tenant) and a scan | C1 confirmed |
| `probes/admin_takeover.sql` | **Vulnerable**: the ADMIN became OWNER, removed the owner, added a stranger as OWNER | H1 confirmed |

**All existing tests pass, and the system still has two exploitable holes.** The suites test what the code was designed to do. They did not test what an attacker can do through the public REST API with the public key. That gap is what the fix round will add.

## Live, read-only checks (reviewdot.in)

| Check | Result |
|---|---|
| Security headers | present (see SECURITY_REPORT.md) |
| `/api/health` | 200, build `review-writer`, mode `live`; the approval and email build is **not deployed** |
| Client source map (`webpack-*.js.map`) | 404, not exposed |
| `/app` signed out | 307 → `/login` |
| `/r/<unknown>` | friendly page, HTTP 200 (L2) |
| Hostinger deployment | source: uploaded zip, Node 22, `next`; Git auto-deploy off; env names: 6 set, no SMTP |

## Coverage against the brief's critical scenarios

| # | Scenario | Covered by | Status |
|---|---|---|---|
| 1 | Org A cannot read org B | `rls_test`, `reporting_test` | **Pass** |
| 1b | Org A cannot write into org B | new probe | **Fail (C1)** |
| 2 | Outlet manager limited to their outlets | `policy_test`, `team_test` | **Pass** |
| 3 | Signed-out users cannot reach dashboards | middleware unit tests, e2e, live check | **Pass** |
| 4 | A user cannot make themselves super admin | `auth_test`, `grants_test` | **Pass in code**; production unverified (C3) |
| 4b | A business admin cannot make themselves owner | new probe | **Fail (H1)** |
| 5 | Expired subscription loses paid features | — | **Not implemented (M3)** |
| 6 | Invalid QR tokens expose nothing | e2e "unknown code never reveals a business" | **Pass** |
| 7 | Webhook replay cannot duplicate benefits | — | **N/A, no payments yet (M3)** |
| 8 | AI cannot invent experiences | `ai.test`, `review-writer.test`, grounding unit tests | **Pass** for the offline writer and the grounding filter; the live model is not evaluated |
| 9 | OTP abuse is rate-limited | — | **Partial**: Supabase limits only (H6) |
| 10 | Account deletion follows retention rules | — | **Not implemented (M1)** |

## Not run

- Load and volume tests (plan in PERFORMANCE_REPORT.md).
- Any test against the production database: forbidden by the brief and by good sense.
- Real SMTP delivery.
- Live-model AI evals (they cost money; they need your approval).
