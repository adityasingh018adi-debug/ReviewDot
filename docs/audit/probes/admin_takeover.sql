-- Reproduces finding H1. Runs inside a transaction and rolls back. Local/staging database ONLY, never production.
\set QUIET on
\set ON_ERROR_STOP off
begin;
insert into auth.users (id,email) values ('c0000000-0000-0000-0000-00000000000a','owner@x.in'),('c0000000-0000-0000-0000-00000000000b','admin@x.in'),('c0000000-0000-0000-0000-00000000000c','stranger@x.in');
insert into organizations (id,name,slug,short_code) values ('c1000000-0000-0000-0000-000000000001','Org','org','OG');
insert into organization_members (organization_id,user_id,role) values
 ('c1000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-00000000000a','OWNER'),
 ('c1000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-00000000000b','ADMIN');
set local role authenticated;
set local request.jwt.claim.sub = 'c0000000-0000-0000-0000-00000000000b';
update organization_members set role='OWNER' where user_id='c0000000-0000-0000-0000-00000000000b';
delete from organization_members where user_id='c0000000-0000-0000-0000-00000000000a';
insert into organization_members (organization_id,user_id,role) values ('c1000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-00000000000c','OWNER');
reset role;
select user_id, role from organization_members order by user_id;
rollback;
