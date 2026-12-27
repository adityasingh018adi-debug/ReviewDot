-- Table privileges for the API roles, as 0019 states them.
--
-- Unlike the other test files this one grants nothing itself: it checks what
-- the migrations leave behind, on a database with no default privileges
-- (reviewdot.in's Supabase project has those switched off, which is how every
-- dashboard page came to fail with "permission denied").
--   psql -d reviewdot -v ON_ERROR_STOP=1 -f supabase/tests/grants_test.sql

\set QUIET on
begin;

create or replace function assert(condition boolean, label text)
returns void language plpgsql as $$
begin
  if not condition then
    raise exception 'FAILED: %', label;
  end if;
  raise notice 'ok  %', label;
end;
$$;

-- Broad grants are only safe on tables that have row level security.
select assert(
  not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  ),
  'every table in public has row level security'
);

-- signed-in users: what the dashboard reads and writes
select assert(has_table_privilege('authenticated', 'organization_members', 'select'), 'authenticated reads memberships');
select assert(has_table_privilege('authenticated', 'organizations', 'select'), 'authenticated reads organizations');
select assert(has_table_privilege('authenticated', 'profiles', 'select'), 'authenticated reads profiles');
select assert(has_table_privilege('authenticated', 'outlets', 'insert'), 'authenticated creates outlets');
select assert(has_table_privilege('authenticated', 'qr_campaigns', 'update'), 'authenticated edits campaigns');
select assert(has_table_privilege('authenticated', 'customer_feedback', 'select'), 'authenticated reads feedback');

-- triage stays column-limited (0005)
select assert(has_column_privilege('authenticated', 'customer_feedback', 'status', 'update'), 'triage may set status');
select assert(has_column_privilege('authenticated', 'customer_feedback', 'assigned_to', 'update'), 'triage may assign');
select assert(not has_column_privilege('authenticated', 'customer_feedback', 'comment', 'update'), 'triage may not rewrite a comment');
select assert(not has_column_privilege('authenticated', 'customer_feedback', 'rating', 'update'), 'triage may not change a rating');

-- approval and identity are not the user's to edit (0021)
select assert(not has_column_privilege('authenticated', 'profiles', 'is_platform_admin', 'update'), 'a user cannot make themselves a platform admin');
select assert(not has_column_privilege('authenticated', 'profiles', 'email', 'update'), 'a user cannot change the email invitations trust');
select assert(has_column_privilege('authenticated', 'profiles', 'full_name', 'update'), 'a user may rename themselves');
select assert(not has_column_privilege('authenticated', 'organizations', 'approval_status', 'update'), 'an owner cannot approve their own business');
select assert(not has_column_privilege('authenticated', 'organizations', 'is_suspended', 'update'), 'an owner cannot lift a suspension');
select assert(not has_column_privilege('authenticated', 'organizations', 'short_code', 'update'), 'printed short codes stay fixed');
select assert(has_column_privilege('authenticated', 'organizations', 'review_writer', 'update'), 'an owner may set the review writer');
select assert(has_function_privilege('authenticated', 'app_review_organization(uuid, text, text)', 'execute'), 'the approval function is callable (it checks the admin itself)');
select assert(not has_function_privilege('anon', 'app_review_organization(uuid, text, text)', 'execute'), 'anon cannot reach the approval function');

-- counters and the ledger stay closed
select assert(not has_table_privilege('authenticated', 'rate_limits', 'select'), 'authenticated cannot read rate limits');
select assert(not has_table_privilege('anon', 'rate_limits', 'select'), 'anon cannot read rate limits');
select assert(
  to_regclass('public.schema_migrations') is null
    or not has_table_privilege('authenticated', 'schema_migrations', 'select'),
  'authenticated cannot read the ledger'
);

-- anon: nothing. The journey is written by the server (0022).
select assert(not has_table_privilege('anon', 'customer_feedback', 'insert'), 'anon cannot write feedback directly');
select assert(not has_table_privilege('anon', 'qr_scans', 'insert'), 'anon cannot write scans directly');
select assert(not has_table_privilege('anon', 'customer_sessions', 'insert'), 'anon cannot write sessions directly');
select assert(not has_table_privilege('authenticated', 'customer_feedback', 'insert'), 'a signed-in user cannot write feedback directly');
select assert(not has_table_privilege('authenticated', 'organization_members', 'insert'), 'nobody adds a member without an invitation');
select assert(has_column_privilege('authenticated', 'organization_members', 'role', 'update'), 'roles stay editable, subject to the guard');
select assert(not has_column_privilege('authenticated', 'organization_members', 'user_id', 'update'), 'a membership cannot be moved to another person');
select assert(not has_column_privilege('authenticated', 'organization_members', 'organization_id', 'update'), 'a membership cannot be moved to another business');
select assert(not has_table_privilege('anon', 'customer_feedback', 'select'), 'anon cannot read feedback');
select assert(not has_table_privilege('anon', 'organization_members', 'select'), 'anon cannot read memberships');
select assert(not has_table_privilege('anon', 'profiles', 'select'), 'anon cannot read profiles');

-- the server's own client, for the scan path and background jobs
select assert(has_table_privilege('service_role', 'qr_campaigns', 'select'), 'service_role resolves a scan code');
select assert(has_table_privilege('service_role', 'qr_scans', 'insert'), 'service_role records a scan');
select assert(has_table_privilege('service_role', 'review_events', 'insert'), 'service_role records a review click');
select assert(has_function_privilege('service_role', 'app_rate_limit(text, integer, integer)', 'execute'), 'service_role counts rate limits');
select assert(has_function_privilege('service_role', 'app_record_usage(uuid, text, integer)', 'execute'), 'service_role meters usage');
select assert(not has_function_privilege('authenticated', 'app_rate_limit(text, integer, integer)', 'execute'), 'authenticated cannot touch rate limits');

rollback;
