-- Shared demo account: login details are locked and the nightly reset wipes
-- only that account's activity. Rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id, aud, role, email, encrypted_password, raw_user_meta_data) values
  ('72000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
    'guest@demo.test', 'original-hash', '{"name":"Guest Reviewer"}'),
  ('72000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
    'fan@demo.test', 'fan-hash', '{"name":"Real Fan"}');
insert into ticketing_private.demo_accounts (user_id) values ('72000000-0000-4000-8000-000000000001');

create temp table fx_seats as
  select seat_id, row_number() over (order by seat_id) as n from public.event_seats
  where event_id = '30000000-0000-4000-8000-000000000001' and not is_blocked
  order by seat_id limit 5;
create temp table fx_ids (name text primary key, id uuid);
grant select on fx_seats to public;
grant select, insert on fx_ids to public;
create function pg_temp.seats(variadic i integer[]) returns uuid[] language sql stable as
  $$ select array_agg(seat_id order by n) from fx_seats where n = any(i) $$;

-- Login details cannot change while the account is listed.
update auth.users set encrypted_password = 'changed-hash', email = 'thief@demo.test',
  email_change = 'thief@demo.test', phone = '639170000000'
  where id = '72000000-0000-4000-8000-000000000001';
select is((select encrypted_password from auth.users where id = '72000000-0000-4000-8000-000000000001'),
  'original-hash', 'The demo password cannot be changed');
select is((select email from auth.users where id = '72000000-0000-4000-8000-000000000001'),
  'guest@demo.test', 'The demo email cannot be changed');
select is((select coalesce(email_change, '') from auth.users where id = '72000000-0000-4000-8000-000000000001'),
  '', 'An email change cannot even be requested');
select is((select phone from auth.users where id = '72000000-0000-4000-8000-000000000001'),
  null, 'A phone number cannot be attached');
update auth.users set last_sign_in_at = now() where id = '72000000-0000-4000-8000-000000000001';
select isnt((select last_sign_in_at from auth.users where id = '72000000-0000-4000-8000-000000000001'),
  null, 'Other updates (like sign-in bookkeeping) still apply');
update auth.users set encrypted_password = 'new-fan-hash' where id = '72000000-0000-4000-8000-000000000002';
select is((select encrypted_password from auth.users where id = '72000000-0000-4000-8000-000000000002'),
  'new-fan-hash', 'Other users can still change their password');

-- The guest buys two seats, holds one more elsewhere and saves an event; a real
-- fan buys one seat. A visitor also renames the guest.
set local role authenticated;
select set_config('request.jwt.claim.sub', '72000000-0000-4000-8000-000000000001', true);
insert into fx_ids select 'guest-hold', public.reserve_seats('30000000-0000-4000-8000-000000000001', pg_temp.seats(1, 2));
insert into fx_ids select 'guest-pay', (public.start_payment((select id from fx_ids where name = 'guest-hold'), 'guest-key-0001') ->> 'paymentId')::uuid;
insert into fx_ids select 'guest-hold-2', public.reserve_seats('30000000-0000-4000-8000-000000000002',
  (select array_agg(seat_id) from (select seat_id from public.event_seats
    where event_id = '30000000-0000-4000-8000-000000000002' and not is_blocked order by seat_id limit 1) s));
insert into public.wishlist_items (event_id) values ('30000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claim.sub', '72000000-0000-4000-8000-000000000002', true);
insert into fx_ids select 'fan-hold', public.reserve_seats('30000000-0000-4000-8000-000000000001', pg_temp.seats(3));
insert into fx_ids select 'fan-pay', (public.start_payment((select id from fx_ids where name = 'fan-hold'), 'fan-key-0001') ->> 'paymentId')::uuid;
reset role;
select is(public.complete_payment((select id from fx_ids where name = 'guest-pay'), 'APPROVED', 'sim_demo_1', '4242') ->> 'status',
  'SUCCEEDED', 'The guest''s purchase goes through');
select is(public.complete_payment((select id from fx_ids where name = 'fan-pay'), 'APPROVED', 'sim_demo_2', '4242') ->> 'status',
  'SUCCEEDED', 'The fan''s purchase goes through');
update public.profiles set name = 'Someone Else' where id = '72000000-0000-4000-8000-000000000001';
select is((select count(*)::int from public.tickets where user_id = '72000000-0000-4000-8000-000000000001'),
  2, 'Fixture: the guest holds two tickets');

-- Only the database owner (pg_cron) can run the reset.
set local role authenticated;
select set_config('request.jwt.claim.sub', '72000000-0000-4000-8000-000000000001', true);
select throws_ok($$select ticketing_private.reset_demo_accounts()$$, '42501', null, 'Signed-in users cannot run the reset');
reset role;

select is(ticketing_private.reset_demo_accounts(),
  '{"accounts": 1, "orders": 1, "reservations": 2, "seatsFreed": 3}'::jsonb,
  'The reset reports what it removed');
select is((select count(*)::int from public.tickets where user_id = '72000000-0000-4000-8000-000000000001'), 0, 'Guest tickets are gone');
select is((select count(*)::int from public.orders where user_id = '72000000-0000-4000-8000-000000000001'), 0, 'Guest orders are gone');
select is((select count(*)::int from public.payments where user_id = '72000000-0000-4000-8000-000000000001'), 0, 'Guest payments are gone');
select is((select count(*)::int from public.reservations where user_id = '72000000-0000-4000-8000-000000000001'), 0, 'Guest holds are gone');
select is((select count(*)::int from public.wishlist_items where user_id = '72000000-0000-4000-8000-000000000001'), 0, 'Guest saved events are gone');
select is((select array_agg(distinct status) from public.event_seats where seat_id = any(pg_temp.seats(1, 2))
  and event_id = '30000000-0000-4000-8000-000000000001'), array['AVAILABLE']::text[], 'The guest''s seats are free again');
select is((select name from public.profiles where id = '72000000-0000-4000-8000-000000000001'), 'Guest Reviewer', 'The display name is restored');
select is((select count(*)::int from public.tickets where user_id = '72000000-0000-4000-8000-000000000002'), 1, 'The real fan keeps their ticket');
select is((select status from public.event_seats where seat_id = (pg_temp.seats(3))[1]
  and event_id = '30000000-0000-4000-8000-000000000001'), 'SOLD', 'The real fan''s seat stays sold');
select is((select count(*)::int from auth.users where id = '72000000-0000-4000-8000-000000000001'), 1, 'The guest account itself remains');

select is(ticketing_private.reset_demo_accounts(),
  '{"accounts": 1, "orders": 0, "reservations": 0, "seatsFreed": 0}'::jsonb,
  'Running it again changes nothing');

select ok(exists (select 1 from cron.job where jobname = 'ticketing-reset-demo-accounts'
  and schedule = '0 19 * * *'), 'The reset runs nightly at 03:00 Manila time');

select * from finish();
rollback;
