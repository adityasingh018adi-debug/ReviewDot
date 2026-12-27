-- 0022 — close direct writes on the customer journey, and stop role escalation
-- inside a business. Audit findings C1 and H1 (docs/audit/AUDIT_REPORT.md).
--
-- C1. The anon key is public by design. 0002 let anon and authenticated insert
-- into qr_scans, customer_sessions and customer_feedback through the REST API,
-- checked only that the campaign was live, and never tied organization_id or
-- outlet_id to that campaign. Anyone holding a campaign id could write
-- unlimited, unvalidated rows into any business, or label a row from their own
-- campaign as someone else's. The website already writes these rows with the
-- service role (src/app-actions/feedback.ts), so the public path served nobody.
--
-- H1. members_write let an ADMIN update or delete any membership — including an
-- OWNER's, and their own role — and insert members without an invitation; and
-- app_create_invite let an ADMIN invite someone as OWNER. Row level security
-- cannot compare a row's old and new values, so the rules are triggers.
--
-- Verify after running (all three must return false):
--   select has_table_privilege('anon', 'customer_feedback', 'insert');
--   select has_table_privilege('authenticated', 'customer_feedback', 'insert');
--   select has_table_privilege('authenticated', 'organization_members', 'insert');
--
-- Down (emergency only — it reopens C1): re-create the three *_public_insert
-- policies from 0002 and `grant insert on qr_scans, customer_sessions,
-- customer_feedback to anon, authenticated`.

-- ------------------------------------------------------------------ C1: grants

drop policy if exists scans_public_insert on qr_scans;
drop policy if exists sessions_public_insert on customer_sessions;
drop policy if exists feedback_public_insert on customer_feedback;

revoke insert on qr_scans, customer_sessions, customer_feedback from anon, authenticated;

-- ------------------------------------------------------- C1: pin to campaign

-- Whoever writes the row, it belongs to its campaign's business and outlet.
-- The service role included: a bug in the server cannot mislabel one either.
create or replace function app_pin_to_campaign()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  owner_org uuid;
  owner_outlet uuid;
begin
  -- Rows without a campaign can only come from the service role now; there is
  -- nothing to pin them to.
  if new.campaign_id is null then
    return new;
  end if;

  select organization_id, outlet_id into owner_org, owner_outlet
    from qr_campaigns where id = new.campaign_id;

  if not found then
    raise exception 'unknown campaign' using errcode = '23503';
  end if;

  new.organization_id := owner_org;
  new.outlet_id := owner_outlet;
  return new;
end;
$$;

revoke all on function app_pin_to_campaign() from public, anon, authenticated;

drop trigger if exists qr_scans_pin_to_campaign on qr_scans;
create trigger qr_scans_pin_to_campaign
  before insert or update of campaign_id, organization_id, outlet_id on qr_scans
  for each row execute function app_pin_to_campaign();

drop trigger if exists customer_sessions_pin_to_campaign on customer_sessions;
create trigger customer_sessions_pin_to_campaign
  before insert or update of campaign_id, organization_id, outlet_id on customer_sessions
  for each row execute function app_pin_to_campaign();

drop trigger if exists customer_feedback_pin_to_campaign on customer_feedback;
create trigger customer_feedback_pin_to_campaign
  before insert or update of campaign_id, organization_id, outlet_id on customer_feedback
  for each row execute function app_pin_to_campaign();

-- --------------------------------------------------------- H1: memberships

-- People join through app_create_organization() or app_accept_invite(), both
-- security definer. Nobody inserts a membership directly, and the only column
-- a person may change on one is the role.
revoke insert, update on organization_members from anon, authenticated;
grant update (role) on organization_members to authenticated;

create or replace function app_role_rank(r org_role)
returns integer
language sql immutable as $$
  select case r
    when 'OWNER' then 5
    when 'ADMIN' then 4
    when 'REGIONAL_MANAGER' then 3
    when 'OUTLET_MANAGER' then 2
    else 1
  end
$$;

create or replace function app_guard_membership()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  actor org_role;
  owners integer;
begin
  -- The service role and migrations have no auth.uid(); they are trusted.
  if auth.uid() is null then
    return coalesce(new, old);
  end if;

  -- A whole organization being deleted takes its memberships with it.
  if tg_op = 'DELETE' and not exists (select 1 from organizations where id = old.organization_id) then
    return old;
  end if;

  actor := app_role(old.organization_id);

  if tg_op = 'UPDATE' then
    if new.role = old.role then
      return new;
    end if;

    -- Nobody raises their own role. Stepping down is allowed (checked below
    -- for the last owner).
    if old.user_id = auth.uid() and app_role_rank(new.role) > app_role_rank(old.role) then
      raise exception 'you cannot raise your own role' using errcode = '42501';
    end if;

    -- Owners and admins are managed by owners alone.
    if old.user_id <> auth.uid()
       and (old.role in ('OWNER', 'ADMIN') or new.role in ('OWNER', 'ADMIN'))
       and actor is distinct from 'OWNER' then
      raise exception 'only an owner can change owners and admins' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'DELETE' and old.user_id <> auth.uid()
     and old.role in ('OWNER', 'ADMIN') and actor is distinct from 'OWNER' then
    raise exception 'only an owner can remove owners and admins' using errcode = '42501';
  end if;

  -- A business always keeps at least one owner.
  if old.role = 'OWNER' and (tg_op = 'DELETE' or new.role <> 'OWNER') then
    select count(*) into owners
      from organization_members
     where organization_id = old.organization_id and role = 'OWNER';
    if owners <= 1 then
      raise exception 'a business must keep at least one owner' using errcode = '42501';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

revoke all on function app_guard_membership() from public, anon, authenticated;

drop trigger if exists organization_members_guard on organization_members;
create trigger organization_members_guard
  before update or delete on organization_members
  for each row execute function app_guard_membership();

-- An invitation is a membership waiting to happen: the same rule applies.
create or replace function app_guard_invite()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and new.role in ('OWNER', 'ADMIN')
     and app_role(new.organization_id) is distinct from 'OWNER' then
    raise exception 'only an owner can invite owners and admins' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function app_guard_invite() from public, anon, authenticated;

drop trigger if exists organization_invites_guard on organization_invites;
create trigger organization_invites_guard
  before insert on organization_invites
  for each row execute function app_guard_invite();
