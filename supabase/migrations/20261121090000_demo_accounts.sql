-- Shared demo accounts: the sample login printed on /login for reviewers.
--
-- Everyone signs in as the same user, so two things would slowly break the
-- demo for the next visitor:
-- * someone changes its password or email (the Auth API lets any signed-in
--   user do that to their own account), and the login on the page stops
--   working;
-- * test purchases pile up until events look sold out.
-- So: login details of a listed account cannot change, and a nightly job wipes
-- its bookings, saved events, queue places and MFA factors and restores its
-- display name. Other users are never touched.
--
-- The account itself is data, created by supabase/demo-account.sql. To change
-- its password, remove it from ticketing_private.demo_accounts first.

create table ticketing_private.demo_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Guest Reviewer'
    check (length(trim(display_name)) between 2 and 100),
  created_at timestamptz not null default now()
);
revoke all on ticketing_private.demo_accounts from public, anon, authenticated;

-- Runs inside Supabase Auth's own UPDATE (as supabase_auth_admin). Instead of
-- raising, which would surface as a 500 from the Auth API, the protected
-- columns silently keep their old values: the caller's "change" is a no-op.
create function ticketing_private.protect_demo_account()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from ticketing_private.demo_accounts where user_id = old.id) then
    new.email := old.email;
    new.encrypted_password := old.encrypted_password;
    new.email_change := old.email_change;
    new.email_change_token_new := old.email_change_token_new;
    new.email_change_token_current := old.email_change_token_current;
    new.phone := old.phone;
    new.phone_change := old.phone_change;
    new.phone_change_token := old.phone_change_token;
  end if;
  return new;
end;
$$;
revoke all on function ticketing_private.protect_demo_account() from public;
create trigger ticketing_protect_demo_account before update on auth.users
for each row execute function ticketing_private.protect_demo_account();

-- Put every demo account back to a clean slate. Children before parents, as in
-- lab_reset. Returns what it removed, for the cron log and manual runs.
create function ticketing_private.reset_demo_accounts()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  demo uuid[];
  holds uuid[];
  seats_freed integer;
  orders_removed integer;
  reservations_removed integer;
begin
  select coalesce(array_agg(user_id), '{}') into demo from ticketing_private.demo_accounts;
  if cardinality(demo) = 0 then
    return jsonb_build_object('accounts', 0);
  end if;
  select coalesce(array_agg(id), '{}') into holds
    from public.reservations where user_id = any(demo);

  delete from public.tickets where user_id = any(demo); -- scans cascade
  with removed as (delete from public.orders where user_id = any(demo) returning 1)
    select count(*) into orders_removed from removed;
  -- One statement, so live seat maps get one broadcast per event.
  with freed as (
    update public.event_seats set status = 'AVAILABLE', reservation_id = null, held_until = null
    where reservation_id = any(holds) returning 1)
    select count(*) into seats_freed from freed;
  delete from public.payments where user_id = any(demo);
  with removed as (delete from public.reservations where id = any(holds) returning 1)
    select count(*) into reservations_removed from removed;
  delete from public.wishlist_items where user_id = any(demo);
  delete from public.waiting_room_entries where user_id = any(demo);

  -- A visitor could enrol an authenticator app on the shared account. Best
  -- effort: Auth's tables are Supabase's, so never let this fail the reset.
  begin
    delete from auth.mfa_factors where user_id = any(demo);
  exception when undefined_table or insufficient_privilege then
    null;
  end;

  update public.profiles p set name = d.display_name
    from ticketing_private.demo_accounts d
    where p.id = d.user_id and p.name is distinct from d.display_name;

  return jsonb_build_object('accounts', cardinality(demo), 'orders', orders_removed,
    'reservations', reservations_removed, 'seatsFreed', seats_freed);
end;
$$;
revoke all on function ticketing_private.reset_demo_accounts() from public;

-- Nightly at 03:00 Asia/Manila (19:00 UTC; pg_cron runs in UTC). Skipped
-- quietly where pg_cron is missing, like the hold cleanup job.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('ticketing-reset-demo-accounts', '0 19 * * *',
      'select ticketing_private.reset_demo_accounts()');
  end if;
end;
$$;
