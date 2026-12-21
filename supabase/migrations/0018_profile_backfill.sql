-- 0018 — profiles for accounts that existed before the signup trigger.
--
-- 0004 creates a profile through an `after insert on auth.users` trigger, which
-- only sees accounts created after it exists. On a project where people signed
-- up before the migrations ran (the live one: sign-in was tried first), those
-- accounts have no profile, and organization_members.user_id references
-- profiles(id), so onboarding fails for exactly the people who arrived first.
--
-- Same columns and rules as app_handle_new_user(). Idempotent: an account that
-- already has a profile is left alone.

insert into profiles (id, email, full_name, avatar_url)
select
  u.id,
  u.email,
  nullif(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'), ''),
  nullif(u.raw_user_meta_data ->> 'avatar_url', '')
from auth.users u
where not exists (select 1 from profiles p where p.id = u.id);
