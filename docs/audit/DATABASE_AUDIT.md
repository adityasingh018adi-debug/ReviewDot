# ReviewDot — Database Audit

Migrations `0001`–`0021`, reviewed in full and applied to a local Postgres 16 with the Supabase `auth` stand-in. Finding IDs refer to [AUDIT_REPORT.md](AUDIT_REPORT.md).

## Inventory against the requested entities

| Requested | Existing | Note |
|---|---|---|
| organizations | `organizations` | approval, suspension, review-writer settings |
| organization_members | `organization_members` + `team_assignments` | outlet scoping via assignments |
| outlets | `outlets` | review links per platform (0013) |
| products | `products` | 0010 |
| qr_codes | `qr_campaigns` | one row per QR code; `type` covers table, product, counter and others |
| feedback | `customer_feedback` | |
| review_links | columns on `outlets` (Google, Zomato, etc.) | a separate table is not needed at current scale |
| campaigns | `qr_campaigns.type = 'campaign'` and the reporting functions | no separate campaign entity grouping several codes; add one if marketing campaigns span outlets |
| subscriptions | `subscriptions` | status and expiry not enforced (M3) |
| subscription_plans | `plans` | prices disagree with the marketing pages (H2) |
| payments | — | **missing** (M3) |
| notifications | `notifications` | table exists, **unused** by the app |
| audit_logs | — | **missing** (M2) |
| ai_usage | `usage_counters` (metric `ai_drafts`) | counts saves, not generations (H3); no cost in rupees |
| support_tickets | — | **missing** (M4) |

## Roles

Existing roles:
- `OWNER`, `ADMIN`, `REGIONAL_MANAGER`, `OUTLET_MANAGER`, `STAFF` (enum `org_role`);
- platform admin, which is `profiles.is_platform_admin`.

Mapping to the brief:

| Brief | Existing |
|---|---|
| SUPER_ADMIN | platform admin |
| ORGANIZATION_OWNER | OWNER |
| ORGANIZATION_ADMIN | ADMIN |
| OUTLET_MANAGER | OUTLET_MANAGER |
| STAFF | STAFF |
| ANALYST | — (missing) |

`ANALYST` (read-only across outlets) does not exist. Adding it means a new enum value plus policy updates in `0002`/`0008` and `permissions.ts`. Recommended, low risk.

## Row level security

- RLS is **enabled on all 22 public tables** (checked from `pg_class.relrowsecurity`).
- Grants are explicit (0019). `rate_limits` and `schema_migrations` are closed to `anon` and `authenticated`.
- Reads are scoped by `app_member_orgs()` or `app_can_see_outlet()`. Tested with two organizations in `rls_test.sql` and `reporting_test.sql`.

Defects:
1. **C1:** three `for insert to anon, authenticated` policies, plus `grant insert … to anon`, allow direct writes. `organization_id` and `outlet_id` are not tied to `campaign_id`.
2. **H1:** `members_write` (`for all using app_is_org_admin`) lets an ADMIN modify any membership, owners included, and insert members without an invitation.
3. **C3 (production only):** column grants from 0021 may not be applied.

## Integrity

- Foreign keys exist on every tenant table, with `on delete cascade` from organizations downwards. Checked: no `references organizations|profiles|auth.users` without a cascade or `set null`.
- Missing integrity rule: nothing enforces `customer_feedback.organization_id = qr_campaigns.organization_id`. The fix is a trigger in 0022, or a composite foreign key `(campaign_id, organization_id)` referencing a unique `(id, organization_id)` on `qr_campaigns`. The trigger is simpler to retrofit.
- Ratings have a check constraint `1..5`; the app also validates them.

## Indexes

Present for the hot paths:
- `customer_feedback (organization_id, created_at desc)`;
- `(organization_id, outlet_id, created_at desc)`;
- open-status partial index;
- `product_id`;
- `qr_scans` by organization, campaign and outlet with time;
- feedback-id indexes on drafts, responses and mentions (0005).

To verify at scale (M8): `review_events (organization_id, created_at)` and `ai_review_drafts (organization_id, created_at)` for the reporting functions. Confirm with `EXPLAIN ANALYZE` on 100,000 rows before adding anything.

## Transactions

`app_create_organization`, `app_accept_invite` and `app_review_organization` are single-statement or single-function transactions. The feedback journey writes one row per step, which is acceptable because each step is independently valid.

## Retention and backups

- **No retention or deletion process exists (M1).**
- Backups rely on Supabase's plan: daily backups on Pro, point-in-time recovery as an add-on. The project's backup tier was not visible to this audit; confirm it in Supabase → Database → Backups.
- Recommended:
  - Pro plan daily backups at minimum;
  - a monthly `pg_dump` restore test to a scratch project;
  - written retention: feedback kept while the account is active, deleted 30 days after workspace deletion; logs 30 days.

## Proposed migration 0022 (not applied; needs approval)

```sql
-- C1: the website writes these with the service role; nobody else needs to
drop policy if exists scans_public_insert on qr_scans;
drop policy if exists sessions_public_insert on customer_sessions;
drop policy if exists feedback_public_insert on customer_feedback;
revoke insert on qr_scans, customer_sessions, customer_feedback from anon, authenticated;

-- C1: a row always belongs to its campaign's business and outlet
create or replace function app_pin_to_campaign() returns trigger
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select organization_id, outlet_id into c from qr_campaigns where id = new.campaign_id;
  if not found then raise exception 'unknown campaign' using errcode = '23503'; end if;
  new.organization_id := c.organization_id;
  new.outlet_id := c.outlet_id;
  return new;
end $$;
-- attached BEFORE INSERT on qr_scans, customer_sessions, customer_feedback

-- H1: replace members_write with separate insert/update/delete policies:
--   no direct INSERT (only app_accept_invite / app_create_organization)
--   UPDATE/DELETE of an OWNER row: owners only, and never the last owner
--   granting ADMIN or OWNER: owners only; nobody changes their own role
```

**Reversible:** the down-script re-creates the three policies and grants exactly as in 0002 and 0019. That reopens the hole, so it is only for emergencies. Tests: the two probes become assertions in `rls_test.sql` and `team_test.sql`.
