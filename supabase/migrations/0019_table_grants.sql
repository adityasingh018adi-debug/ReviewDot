-- 0019: grant the API roles access to the tables, explicitly.
--
-- Every earlier migration assumed Supabase's default privileges: a table
-- created in `public` used to be granted to anon, authenticated and
-- service_role automatically, so only the narrowings (column-level triage,
-- rate_limits, function execute) were ever written down. Newer projects can
-- have that switched off. reviewdot.in's project does, and every dashboard
-- page failed with "permission denied for table organization_members" for a
-- signed-in user. Row level security only decides which rows a role sees; a
-- role with no table privilege gets an error before RLS is consulted.
--
-- So the grants are stated here and no longer depend on project settings.
-- Who may see which rows is still decided by the policies (0002 onwards).
-- Running this on a project that does have the defaults changes nothing it
-- shouldn't: it re-applies the same narrowings at the end.
--
-- A table added after this must grant its own access in the same migration.

grant usage on schema public to anon, authenticated, service_role;

-- service_role: the server's own client, for the anonymous scan path
-- (/r/{code}) and background jobs. It bypasses RLS; it still needs grants.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- authenticated: a signed-in user, through serverClient(). RLS decides rows.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- anon: only what the public insert policies in 0002 allow. Nothing to read.
grant insert on qr_scans, customer_sessions, customer_feedback to anon;

-- Re-apply the deliberate narrowings, which the broad grants above would
-- otherwise widen again.

-- 0005: staff triage may change status and assignment, nothing else.
revoke update on customer_feedback from anon, authenticated;
grant update (status, assigned_to) on customer_feedback to authenticated;

-- 0011: counters are written only through the security-definer function.
revoke all on rate_limits from anon, authenticated;

-- The migration ledger is for the runner alone.
do $$ begin
  if to_regclass('public.schema_migrations') is not null then
    execute 'revoke all on schema_migrations from anon, authenticated';
  end if;
end $$;
