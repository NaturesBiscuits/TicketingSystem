create table public.organizers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 100),
  slug text not null unique check (length(slug) between 2 and 100 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '',
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.organizer_members (
  organizer_id uuid not null references public.organizers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete restrict,
  role text not null check (role in ('OWNER', 'EDITOR', 'VIEWER')),
  created_at timestamptz not null default now(),
  primary key (organizer_id, user_id)
);
create unique index organizer_one_owner on public.organizer_members(organizer_id)
where role = 'OWNER';
create index organizer_members_by_user on public.organizer_members(user_id, organizer_id);
create index organizers_by_owner on public.organizers(owner_user_id);
create trigger organizers_updated_at before update on public.organizers
for each row execute function ticketing_private.set_updated_at();

-- Only a trusted ORGANIZER/ADMIN profile may create a workspace. Never read
-- privileged roles from user-editable Auth metadata.
create function public.create_organizer(p_name text, p_slug text, p_description text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); result uuid;
begin
  if actor is null or not exists (
    select 1 from public.profiles where id = actor and role in ('ORGANIZER', 'ADMIN')
  ) then raise exception 'Organizer access required' using errcode = '42501'; end if;
  -- One SQL statement also works if the caller SET CONSTRAINTS ALL IMMEDIATE.
  with created as (
    insert into public.organizers(name, slug, description, owner_user_id)
    values (trim(p_name), lower(trim(p_slug)), coalesce(p_description, ''), actor) returning id
  ), membership as (
    insert into public.organizer_members(organizer_id, user_id, role)
    select id, actor, 'OWNER' from created returning organizer_id
  ) select organizer_id into result from membership;
  return result;
end;
$$;
revoke all on function public.create_organizer(text, text, text) from public, anon;
grant execute on function public.create_organizer(text, text, text) to authenticated;

-- No direct membership writes. Ownership transfer is deliberately not offered.
-- Passing NULL removes a non-owner membership; otherwise only EDITOR/VIEWER.
create function public.set_organizer_member(p_organizer_id uuid, p_user_id uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare owner_id uuid;
begin
  select owner_user_id into owner_id from public.organizers
    where id = p_organizer_id for update;
  if auth.uid() is null or owner_id is distinct from auth.uid() then
    raise exception 'Only the organizer owner may manage members' using errcode = '42501';
  end if;
  if p_user_id = owner_id or (p_role is not null and p_role not in ('EDITOR', 'VIEWER')) then
    raise exception 'Owner membership cannot be assigned or changed' using errcode = '42501';
  end if;
  if p_role is null then
    delete from public.organizer_members where organizer_id = p_organizer_id and user_id = p_user_id;
  else
    insert into public.organizer_members(organizer_id, user_id, role)
    values (p_organizer_id, p_user_id, p_role)
    on conflict (organizer_id, user_id) do update set role = excluded.role;
  end if;
end;
$$;
revoke all on function public.set_organizer_member(uuid, uuid, text) from public, anon;
grant execute on function public.set_organizer_member(uuid, uuid, text) to authenticated;

-- Deferred checks keep the owner row and OWNER membership consistent, including
-- during trusted seed/provisioning operations that update both in one transaction.
create function ticketing_private.check_organizer_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if tg_table_name = 'organizers' then target := coalesce(new.id, old.id);
  else target := coalesce(new.organizer_id, old.organizer_id); end if;
  if exists (select 1 from public.organizers o where o.id = target and not exists (
    select 1 from public.organizer_members m
    where m.organizer_id = o.id and m.user_id = o.owner_user_id and m.role = 'OWNER'
  )) then raise exception 'Organizer must have its matching owner membership' using errcode = '23514'; end if;
  return null;
end;
$$;
revoke all on function ticketing_private.check_organizer_owner() from public;
create constraint trigger organizers_owner_consistent after insert or update on public.organizers
deferrable initially deferred for each row execute function ticketing_private.check_organizer_owner();
create constraint trigger members_owner_consistent after insert or update or delete on public.organizer_members
deferrable initially deferred for each row execute function ticketing_private.check_organizer_owner();
