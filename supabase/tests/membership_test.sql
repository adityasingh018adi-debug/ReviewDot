-- Who may change whose role (0022, audit finding H1).
--
-- Unlike the other files this one does NOT grant itself broad table access:
-- it runs on exactly the grants the migrations leave, because the hole it pins
-- was in those grants and policies. Before 0022 an ADMIN could make themselves
-- OWNER, remove the real owner and add anyone as an owner without an invite.

\set QUIET on
begin;

create or replace function assert(condition boolean, label text)
returns void language plpgsql as $$
begin
  if not condition then raise exception 'FAILED: %', label; end if;
  raise notice 'ok  %', label;
end;
$$;

-- refused(sql, label): the statement must fail with insufficient_privilege
create or replace function refused(statement text, label text)
returns void language plpgsql as $$
begin
  execute statement;
  raise exception 'FAILED: %', label;
exception when insufficient_privilege then
  raise notice 'ok  %', label;
end;
$$;
grant execute on function assert(boolean, text), refused(text, text) to authenticated;

insert into auth.users (id, email) values
  ('d0000000-0000-0000-0000-00000000000a', 'owner@m.test'),
  ('d0000000-0000-0000-0000-00000000000b', 'admin@m.test'),
  ('d0000000-0000-0000-0000-00000000000c', 'staff@m.test'),
  ('d0000000-0000-0000-0000-00000000000d', 'stranger@m.test');

insert into organizations (id, name, slug, short_code) values
  ('d1000000-0000-0000-0000-000000000001', 'Member Org', 'member-org', 'MO');

insert into organization_members (id, organization_id, user_id, role) values
  ('d2000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000a', 'OWNER'),
  ('d2000000-0000-0000-0000-00000000000b', 'd1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000b', 'ADMIN'),
  ('d2000000-0000-0000-0000-00000000000c', 'd1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000c', 'STAFF');

create or replace function role_of(member uuid) returns org_role
language sql security definer set search_path = public as $$
  select role from organization_members where id = member
$$;
grant execute on function role_of(uuid) to authenticated;

-- ---------------------------------------------------------------- an ADMIN

set local role authenticated;
set local request.jwt.claim.sub = 'd0000000-0000-0000-0000-00000000000b';

select refused($$update organization_members set role = 'OWNER' where id = 'd2000000-0000-0000-0000-00000000000b'$$,
  'an admin cannot make themselves owner');
select refused($$delete from organization_members where id = 'd2000000-0000-0000-0000-00000000000a'$$,
  'an admin cannot remove the owner');
select refused($$update organization_members set role = 'STAFF' where id = 'd2000000-0000-0000-0000-00000000000a'$$,
  'an admin cannot demote the owner');
select refused($$insert into organization_members (organization_id, user_id, role) values ('d1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'OWNER')$$,
  'an admin cannot add anyone without an invitation');
select refused($$update organization_members set role = 'ADMIN' where id = 'd2000000-0000-0000-0000-00000000000c'$$,
  'an admin cannot make someone else an admin');
select refused($$select app_create_invite('d1000000-0000-0000-0000-000000000001', 'new-owner@m.test', 'OWNER')$$,
  'an admin cannot invite an owner');
select refused($$select app_create_invite('d1000000-0000-0000-0000-000000000001', 'new-admin@m.test', 'ADMIN')$$,
  'an admin cannot invite an admin');
select refused($$update organization_members set user_id = 'd0000000-0000-0000-0000-00000000000d' where id = 'd2000000-0000-0000-0000-00000000000c'$$,
  'a membership cannot be handed to another person');

update organization_members set role = 'OUTLET_MANAGER' where id = 'd2000000-0000-0000-0000-00000000000c';
select assert(role_of('d2000000-0000-0000-0000-00000000000c') = 'OUTLET_MANAGER', 'an admin still manages the roles below admin');
select assert(app_create_invite('d1000000-0000-0000-0000-000000000001', 'new-staff@m.test', 'STAFF') is not null,
  'and still invites staff');

-- ---------------------------------------------------------------- STAFF-level member

set local request.jwt.claim.sub = 'd0000000-0000-0000-0000-00000000000c';
update organization_members set role = 'OWNER' where id = 'd2000000-0000-0000-0000-00000000000c';
select assert(role_of('d2000000-0000-0000-0000-00000000000c') = 'OUTLET_MANAGER', 'a manager cannot promote themselves (no row is theirs to write)');

-- ---------------------------------------------------------------- the OWNER

set local request.jwt.claim.sub = 'd0000000-0000-0000-0000-00000000000a';

select refused($$update organization_members set role = 'ADMIN' where id = 'd2000000-0000-0000-0000-00000000000a'$$,
  'the only owner cannot step down');
select refused($$delete from organization_members where id = 'd2000000-0000-0000-0000-00000000000a'$$,
  'the only owner cannot leave');

update organization_members set role = 'ADMIN' where id = 'd2000000-0000-0000-0000-00000000000c';
select assert(role_of('d2000000-0000-0000-0000-00000000000c') = 'ADMIN', 'an owner can make someone an admin');
select assert(app_create_invite('d1000000-0000-0000-0000-000000000001', 'co-owner@m.test', 'OWNER') is not null,
  'an owner can invite another owner');

update organization_members set role = 'OWNER' where id = 'd2000000-0000-0000-0000-00000000000b';
select assert(role_of('d2000000-0000-0000-0000-00000000000b') = 'OWNER', 'an owner can hand ownership to an admin');
update organization_members set role = 'ADMIN' where id = 'd2000000-0000-0000-0000-00000000000a';
select assert(role_of('d2000000-0000-0000-0000-00000000000a') = 'ADMIN', 'and then step down, now that another owner exists');

-- ---------------------------------------------------------------- stepping down is never escalation

set local request.jwt.claim.sub = 'd0000000-0000-0000-0000-00000000000c';
update organization_members set role = 'STAFF' where id = 'd2000000-0000-0000-0000-00000000000c';
select assert(role_of('d2000000-0000-0000-0000-00000000000c') = 'STAFF', 'an admin may step down themselves');

rollback;
