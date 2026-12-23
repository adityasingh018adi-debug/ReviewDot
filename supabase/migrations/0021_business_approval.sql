-- 0021: a new business waits for approval before it can collect reviews.
--
-- Anyone can sign up and register a business (app_create_organization), but
-- it starts as `pending`. Until a platform admin approves it:
--   * it cannot add outlets beyond the one it registered with, QR codes, or
--     products (trigger below, so the API cannot be used around the UI), and
--   * no scan of any of its codes is live (app_campaign_is_live), so no
--     customer can leave feedback for it.
-- Businesses that already exist are approved: this only changes sign-up.
--
-- It also closes two holes that 0019's table-wide grants opened, because the
-- approval would be meaningless without them:
--   * profiles: a user could set their own is_platform_admin, which reads
--     every organization and would now approve businesses, or their own email,
--     which app_accept_invite() trusts to join someone else's organization.
--   * organizations: an owner could set their own is_suspended, slug, short
--     code, and now approval_status.
-- Updates on both tables are now limited to the columns the app edits.

-- ---------------------------------------------------------------- columns

alter table organizations
  add column if not exists approval_status text not null default 'approved',
  add column if not exists approval_note text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references profiles (id) on delete set null;

alter table organizations drop constraint if exists organizations_approval_status_check;
alter table organizations
  add constraint organizations_approval_status_check
  check (approval_status in ('pending', 'approved', 'rejected'));

-- ---------------------------------------------------------------- column privileges

revoke update on profiles from authenticated, anon;
grant update (full_name, phone, avatar_url) on profiles to authenticated;

revoke update on organizations from authenticated, anon;
grant update (name, category, country, city, logo_url, review_writer) on organizations to authenticated;

-- ---------------------------------------------------------------- sign-ups start pending

-- Organizations have no insert policy: app_create_organization() is the only
-- way a user creates one, and it runs with the caller's auth.uid(). Seeds,
-- migrations and support scripts run without one and stay approved, as does a
-- platform admin creating their own.
create or replace function app_new_org_pending()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not app_is_platform_admin() then
    new.approval_status := 'pending';
    new.reviewed_at := null;
    new.reviewed_by := null;
  end if;
  return new;
end;
$$;

drop trigger if exists organizations_start_pending on organizations;
create trigger organizations_start_pending
  before insert on organizations
  for each row execute function app_new_org_pending();

-- ---------------------------------------------------------------- nothing to list until approved

create or replace function app_org_is_approved(org uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approval_status = 'approved' from organizations where id = org), false)
$$;

create or replace function app_require_approved_org()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if app_org_is_approved(new.organization_id) then
    return new;
  end if;
  -- the one outlet a business registers with is part of the request itself
  if tg_table_name = 'outlets'
     and not exists (select 1 from outlets where organization_id = new.organization_id) then
    return new;
  end if;
  raise exception 'this business is waiting for approval' using errcode = '42501';
end;
$$;

drop trigger if exists outlets_require_approval on outlets;
create trigger outlets_require_approval
  before insert on outlets
  for each row execute function app_require_approved_org();

drop trigger if exists products_require_approval on products;
create trigger products_require_approval
  before insert on products
  for each row execute function app_require_approved_org();

drop trigger if exists campaigns_require_approval on qr_campaigns;
create trigger campaigns_require_approval
  before insert on qr_campaigns
  for each row execute function app_require_approved_org();

-- The public scan path: a code is live only for an approved business. Covers
-- the anon insert policies on scans, sessions and feedback.
create or replace function app_campaign_is_live(campaign uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from qr_campaigns c
    join outlets o on o.id = c.outlet_id
    join organizations org on org.id = c.organization_id
    where c.id = campaign
      and c.status = 'active'
      and o.status = 'active'
      and org.is_suspended = false
      and org.approval_status = 'approved'
  )
$$;

-- ---------------------------------------------------------------- the decision

-- Only a platform admin decides. Security definer because owners may no longer
-- update approval_status at all; the check here is the whole authorization.
create or replace function app_review_organization(org uuid, decision text, note text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not app_is_platform_admin() then
    raise exception 'only a platform admin can approve a business' using errcode = '42501';
  end if;
  if decision not in ('approved', 'rejected', 'pending') then
    raise exception 'unknown decision %', decision using errcode = '22023';
  end if;

  update organizations
     set approval_status = decision,
         approval_note = nullif(trim(coalesce(note, '')), ''),
         reviewed_at = now(),
         reviewed_by = auth.uid()
   where id = org;

  if not found then
    raise exception 'no such business' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function app_review_organization(uuid, text, text) from public, anon;
grant execute on function app_review_organization(uuid, text, text) to authenticated;
revoke all on function app_org_is_approved(uuid) from public, anon;
grant execute on function app_org_is_approved(uuid) to authenticated, service_role;
