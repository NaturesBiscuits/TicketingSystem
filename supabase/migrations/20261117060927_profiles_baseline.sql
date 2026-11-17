-- Baseline for a fresh local database; retain the name/role contract used by Auth.
-- Read supabase/README.md before applying to an existing hosted schema.
create schema if not exists ticketing_private;
revoke all on schema ticketing_private from public;
grant usage on schema ticketing_private to anon, authenticated, service_role;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'Ticketing member',
  role text not null default 'CUSTOMER'
    check (role in ('CUSTOMER', 'ORGANIZER', 'ADMIN')),
  created_at timestamptz not null default now()
);
alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists updated_at timestamptz not null default now();

create function ticketing_private.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function ticketing_private.set_updated_at() from public;
create trigger profiles_updated_at before update on public.profiles
for each row execute function ticketing_private.set_updated_at();

create function ticketing_private.create_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, role)
  values (
    new.id,
    case when length(trim(new.raw_user_meta_data ->> 'name')) >= 2
      then left(trim(new.raw_user_meta_data ->> 'name'), 100)
      else 'Ticketing member' end,
    'CUSTOMER'
  ) on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function ticketing_private.create_profile() from public;
-- Hosted reconciliation (inspected 2026-11-18): the hosted project already has
-- a legacy signup trigger that inserts without ON CONFLICT and allows 1-character
-- names. Two signup triggers would duplicate work and the legacy one would fail
-- the name validation below, so replace it with this baseline's trigger. The
-- hosted email-sync triggers and profiles.email column are kept as they are.
drop trigger if exists ticketing_auth_user_created on auth.users;
drop function if exists public.ticketing_create_profile();
create trigger ticketing_create_profile after insert on auth.users
for each row execute function ticketing_private.create_profile();
insert into public.profiles (id, name, role)
select id, case when length(trim(raw_user_meta_data ->> 'name')) >= 2
  then left(trim(raw_user_meta_data ->> 'name'), 100) else 'Ticketing member' end,
  'CUSTOMER'
from auth.users on conflict (id) do nothing;

alter table public.profiles enable row level security;
-- Replace prior profile policies: permissive legacy policies must not survive.
do $$ declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname = 'public' and tablename = 'profiles'
  loop execute format('drop policy %I on public.profiles', p.policyname); end loop;
end $$;
revoke all on public.profiles from public, anon, authenticated;
-- Also remove legacy column grants, which survive a table-level REVOKE.
do $$ declare c record;
begin
  for c in select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
  loop
    execute format('revoke all (%I) on public.profiles from public, anon, authenticated', c.column_name);
  end loop;
end $$;
grant select on public.profiles to authenticated;
grant update (name, avatar_url) on public.profiles to authenticated;
grant all on public.profiles to service_role;
create policy profiles_read_self on public.profiles for select to authenticated
using (id = (select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated
using (id = (select auth.uid())) with check (id = (select auth.uid()));

create function ticketing_private.validate_profile()
returns trigger language plpgsql set search_path = '' as $$
begin
  if length(trim(new.name)) not between 2 and 100 then
    raise exception 'Profile name must contain 2 to 100 characters' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function ticketing_private.validate_profile() from public;
create trigger profiles_validate before insert or update on public.profiles
for each row execute function ticketing_private.validate_profile();
