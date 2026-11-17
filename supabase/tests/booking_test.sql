-- Phases 2-4: holds, payments, tickets, waiting room, organizer RPCs, broadcasts.
-- Runs in one rolled-back transaction. now() is fixed for a transaction, so
-- expiry is simulated by moving deadlines into the past as the owner role.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id, aud, role, raw_user_meta_data) values
  ('70000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', '{"name":"Fan Alpha"}'),
  ('70000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', '{"name":"Fan Bravo"}');
update public.profiles set role = 'ORGANIZER' where id = '10000000-0000-4000-8000-000000000001';

-- Fixture seats on the published "After Hours Demo" event, plus one blocked seat.
create temp table fx_seats as
  select seat_id, row_number() over (order by seat_id) as n from public.event_seats
  where event_id = '30000000-0000-4000-8000-000000000001' and not is_blocked
  order by seat_id limit 10;
create temp table fx_blocked as
  select seat_id from public.event_seats
  where event_id = '30000000-0000-4000-8000-000000000001' and is_blocked limit 1;
create temp table fx_ids (name text primary key, id uuid);
grant select on fx_seats, fx_blocked to public;
grant select, insert on fx_ids to public;
create function pg_temp.seat(i integer) returns uuid language sql stable as
  $$ select seat_id from fx_seats where n = i $$;
create function pg_temp.seats(variadic i integer[]) returns uuid[] language sql stable as
  $$ select array_agg(seat_id order by n) from fx_seats where n = any(i) $$;

select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('reservations','reservation_items','payments','orders','tickets','waiting_room_entries')
  and c.relrowsecurity), 6, 'All booking tables enable RLS');

-- Anonymous visitors can browse the seat map but never hold seats.
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select is((select count(*)::int from public.get_event_seat_map('30000000-0000-4000-8000-000000000001')), 384, 'Anonymous seat map returns every seat');
select throws_ok($$select public.reserve_seats('30000000-0000-4000-8000-000000000001', pg_temp.seats(1))$$, '42501', null, 'Anonymous users cannot reserve');
select throws_ok($$select * from public.reservations$$, '42501', null, 'Anonymous users cannot read reservations');
select throws_ok($$select * from public.get_event_seat_map('30000000-0000-4000-8000-000000000004')$$, 'P0001', 'This event could not be found.', 'Draft seat maps are hidden from the public');
reset role;

-- Fan A holds two seats.
set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-4000-8000-000000000001', true);
select lives_ok($$insert into fx_ids select 'a1', public.reserve_seats('30000000-0000-4000-8000-000000000001', pg_temp.seats(1, 2))$$, 'A fan can hold two free seats');
select is((select count(*)::int from public.get_event_seat_map('30000000-0000-4000-8000-000000000001')
  where seat_id = any(pg_temp.seats(1, 2)) and status = 'HELD'), 2, 'Held seats show as HELD');
select is((select count(*)::int from public.reservation_items where reservation_id = (select id from fx_ids where name = 'a1')), 2, 'Hold snapshots both seats');
select ok((select expires_at = now() + interval '10 minutes' from public.reservations where id = (select id from fx_ids where name = 'a1')), 'Holds last ten minutes');
select throws_ok($$select public.reserve_seats('30000000-0000-4000-8000-000000000001', '{}'::uuid[])$$, 'P0001', 'Choose between 1 and 8 different seats.', 'Empty selection is rejected');
select throws_ok($$select public.reserve_seats('30000000-0000-4000-8000-000000000001', pg_temp.seats(1,2,3,4,5,6,7,8,9))$$, 'P0001', 'Choose between 1 and 8 different seats.', 'More than eight seats is rejected');
select throws_ok($$select public.reserve_seats('30000000-0000-4000-8000-000000000001', array[pg_temp.seat(3), pg_temp.seat(3)])$$, 'P0001', 'Choose between 1 and 8 different seats.', 'Duplicate seat IDs are rejected');
select throws_ok($$select public.reserve_seats('30000000-0000-4000-8000-000000000004', pg_temp.seats(3))$$, 'P0001', 'This event is not open for booking.', 'Draft events cannot be booked');
select throws_ok($$update public.event_seats set status = 'AVAILABLE', reservation_id = null, held_until = null$$, '42501', null, 'Fans cannot release seats directly');
select throws_ok($$select public.complete_payment(gen_random_uuid(), 'APPROVED')$$, '42501', null, 'Fans cannot call the payment webhook');
reset role;

-- Fan B races for an overlapping set: all-or-nothing, nothing partially held.
set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-4000-8000-000000000002', true);
select throws_ok($$select public.reserve_seats('30000000-0000-4000-8000-000000000001', pg_temp.seats(2, 3))$$, 'P0001', 'One or more seats were just taken. Refresh availability and choose again.', 'A seat already held cannot be held again');
select is((select status from public.get_event_seat_map('30000000-0000-4000-8000-000000000001') where seat_id = pg_temp.seat(3)), 'AVAILABLE', 'The free seat in a failed request is not left held');
select is((select count(*)::int from public.reservations), 0, 'A failed hold leaves no reservation row');
select is((select count(*)::int from public.reservations where id = (select id from fx_ids where name = 'a1')), 0, 'Fans cannot read another fan''s hold');
select throws_ok($$select public.cancel_reservation((select id from fx_ids where name = 'a1'))$$, 'P0001', 'Reservation not found.', 'Fans cannot cancel another fan''s hold');
select throws_ok($$select public.reserve_seats('30000000-0000-4000-8000-000000000001', array[(select seat_id from fx_blocked)])$$, 'P0001', 'One or more seats were just taken. Refresh availability and choose again.', 'Blocked seats cannot be held');
select throws_ok($$select public.start_payment((select id from fx_ids where name = 'a1'), 'bravo-key-0001')$$, 'P0001', 'Reservation not found.', 'Fans cannot pay for another fan''s hold');
reset role;

-- Fan A pays: idempotent start, single-use webhook, one ticket per seat.
set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-4000-8000-000000000001', true);
insert into fx_ids select 'p1', (public.start_payment((select id from fx_ids where name = 'a1'), 'alpha-key-0001') ->> 'paymentId')::uuid;
select is((public.start_payment((select id from fx_ids where name = 'a1'), 'alpha-key-0001') ->> 'paymentId')::uuid,
  (select id from fx_ids where name = 'p1'), 'Retrying with the same key returns the same payment');
select is((select count(*)::int from public.payments), 1, 'Retries do not create extra payments');
select is((select amount_minor from public.payments where id = (select id from fx_ids where name = 'p1')),
  (select sum(price_minor)::bigint from public.reservation_items where reservation_id = (select id from fx_ids where name = 'a1')),
  'The server computes the amount from the hold snapshot');
select throws_ok($$select public.start_payment(gen_random_uuid(), 'alpha-key-0001')$$, 'P0001', 'This payment request key belongs to another reservation.', 'A key cannot be reused for another reservation');
reset role;

set local role service_role;
select is(public.complete_payment((select id from fx_ids where name = 'p1'), 'APPROVED', 'sim_1', '4242') ->> 'status', 'SUCCEEDED', 'Approved webhook confirms the payment');
select is(public.complete_payment((select id from fx_ids where name = 'p1'), 'APPROVED', 'sim_1', '4242') ->> 'status', 'SUCCEEDED', 'Replayed webhook is accepted idempotently');
select is((select count(*)::int from public.orders where reservation_id = (select id from fx_ids where name = 'a1')), 1, 'Replayed webhook still creates exactly one order');
select is((select count(*)::int from public.tickets where seat_id = any(pg_temp.seats(1, 2))), 2, 'Exactly one ticket per seat');
select is((select count(*)::int from public.event_seats where seat_id = any(pg_temp.seats(1, 2))
  and event_id = '30000000-0000-4000-8000-000000000001' and status = 'SOLD'), 2, 'Paid seats are SOLD');
select is((select status from public.reservations where id = (select id from fx_ids where name = 'a1')), 'CONFIRMED', 'Paid hold is confirmed');
select is(public.complete_payment((select id from fx_ids where name = 'p1'), 'DECLINED') ->> 'status', 'SUCCEEDED', 'A late decline cannot undo a recorded success');
reset role;

select throws_ok($$insert into public.tickets (order_id,user_id,event_id,seat_id,section_name,row_label,seat_number,price_minor)
  select order_id,user_id,event_id,seat_id,section_name,row_label,seat_number,price_minor from public.tickets where seat_id = pg_temp.seat(1)$$,
  '23505', null, 'The database refuses a second ticket for the same seat, even for privileged SQL');
select throws_ok($$update public.event_seats set status = 'HELD' where seat_id = pg_temp.seat(1) and event_id = '30000000-0000-4000-8000-000000000001'$$,
  '23514', null, 'A seat cannot be HELD without an owner and deadline');

set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-4000-8000-000000000001', true);
select is(public.start_payment((select id from fx_ids where name = 'a1'), 'alpha-key-0002') ->> 'status', 'SUCCEEDED', 'Paying a confirmed hold returns the existing success');
select ok(public.start_payment((select id from fx_ids where name = 'a1'), 'alpha-key-0002') ->> 'orderId' is not null, 'The success points to the order');
select is((select count(*)::int from public.tickets), 2, 'Fans read their own tickets');
select is((select count(*)::int from public.orders), 1, 'Fans read their own orders');
select throws_ok($$select check_in_secret from public.tickets$$, '42501', null, 'Ticket check-in secrets are not readable by fans');
-- One live hold per event: a new hold replaces the old one.
select lives_ok($$insert into fx_ids select 'a2', public.reserve_seats('30000000-0000-4000-8000-000000000001', pg_temp.seats(5))$$, 'Fan holds a seat');
select lives_ok($$insert into fx_ids select 'a3', public.reserve_seats('30000000-0000-4000-8000-000000000001', pg_temp.seats(6))$$, 'Fan starts another hold for the same event');
select is((select status from public.reservations where id = (select id from fx_ids where name = 'a2')), 'CANCELLED', 'The previous hold is released');
select is((select status from public.get_event_seat_map('30000000-0000-4000-8000-000000000001') where seat_id = pg_temp.seat(5)), 'AVAILABLE', 'The previously held seat is free again');
select lives_ok($$select public.cancel_reservation((select id from fx_ids where name = 'a3'))$$, 'Fan cancels their hold');
select is((select status from public.get_event_seat_map('30000000-0000-4000-8000-000000000001') where seat_id = pg_temp.seat(6)), 'AVAILABLE', 'Cancelling releases the seat');
select throws_ok($$select public.cancel_reservation((select id from fx_ids where name = 'a1'))$$, 'P0001', 'This reservation is already confirmed.', 'Confirmed holds cannot be cancelled');
select lives_ok($$insert into fx_ids select 'a4', public.reserve_seats('30000000-0000-4000-8000-000000000001', pg_temp.seats(4))$$, 'Fan holds a seat that will lapse');
reset role;

-- Expiry: lapse A's hold without any cleanup job running.
update public.reservations set created_at = now() - interval '20 minutes', expires_at = now() - interval '1 second'
  where id = (select id from fx_ids where name = 'a4');
update public.event_seats set held_until = now() - interval '1 second'
  where reservation_id = (select id from fx_ids where name = 'a4');
set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-4000-8000-000000000002', true);
select is((select status from public.get_event_seat_map('30000000-0000-4000-8000-000000000001') where seat_id = pg_temp.seat(4)), 'AVAILABLE', 'A lapsed hold reads as available immediately');
select lives_ok($$insert into fx_ids select 'b1', public.reserve_seats('30000000-0000-4000-8000-000000000001', pg_temp.seats(4))$$, 'Another fan can claim a lapsed hold');
select is((select count(*)::int from public.reservations where id = (select id from fx_ids where name = 'b1') and status = 'ACTIVE'), 1, 'The new hold is active');
insert into fx_ids select 'pb1', (public.start_payment((select id from fx_ids where name = 'b1'), 'bravo-key-0002') ->> 'paymentId')::uuid;
insert into fx_ids select 'pb2', (public.start_payment((select id from fx_ids where name = 'b1'), 'bravo-key-0003') ->> 'paymentId')::uuid;
reset role;
select is((select status from public.reservations where id = (select id from fx_ids where name = 'a4')), 'EXPIRED', 'The lapsed hold is marked expired when reclaimed');

set local role service_role;
select is(public.complete_payment((select id from fx_ids where name = 'pb1'), 'DECLINED', 'sim_2', '0002', 'card_declined') ->> 'status', 'FAILED', 'Declined card fails the payment');
reset role;
select is((select status from public.reservations where id = (select id from fx_ids where name = 'b1')), 'ACTIVE', 'A decline keeps the hold so the fan can retry');
-- Payment approved after the hold lapsed: refunded, nothing sold.
update public.reservations set created_at = now() - interval '20 minutes', expires_at = now() - interval '1 second'
  where id = (select id from fx_ids where name = 'b1');
update public.event_seats set held_until = now() - interval '1 second'
  where reservation_id = (select id from fx_ids where name = 'b1');
set local role service_role;
select is(public.complete_payment((select id from fx_ids where name = 'pb2'), 'APPROVED', 'sim_3', '4242') ->> 'status', 'REFUNDED', 'A payment after the hold lapsed is refunded');
reset role;
select is((select failure_code from public.payments where id = (select id from fx_ids where name = 'pb2')), 'HOLD_EXPIRED', 'The refund records why');
select is((select count(*)::int from public.orders where reservation_id = (select id from fx_ids where name = 'b1')), 0, 'No order exists for a lapsed hold');
select is((select status from public.event_seats where event_id = '30000000-0000-4000-8000-000000000001' and seat_id = pg_temp.seat(4)), 'AVAILABLE', 'The lapsed seat is released, not sold');

-- Cleanup job: releases lapsed holds and broadcasts the change.
set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-4000-8000-000000000001', true);
insert into fx_ids select 'a5', public.reserve_seats('30000000-0000-4000-8000-000000000001', pg_temp.seats(7, 8));
reset role;
update public.reservations set created_at = now() - interval '20 minutes', expires_at = now() - interval '1 second'
  where id = (select id from fx_ids where name = 'a5');
update public.event_seats set held_until = now() - interval '1 second'
  where reservation_id = (select id from fx_ids where name = 'a5');
select is(ticketing_private.release_expired_holds(), 2, 'Cleanup releases both lapsed seats');
select is((select count(*)::int from public.event_seats where reservation_id = (select id from fx_ids where name = 'a5')), 0, 'No seat still points at the lapsed hold');
select ok(exists (select 1 from realtime.messages where topic = 'event:30000000-0000-4000-8000-000000000001:seats'
  and event = 'seats_changed' and not private), 'Seat changes are broadcast on the public event topic');
select ok(not exists (select 1 from realtime.messages where topic = 'event:30000000-0000-4000-8000-000000000001:seats'
  and payload::text like '%' || '70000000-0000-4000-8000-000000000001' || '%'), 'Broadcasts never include fan IDs');
select ok(exists (select 1 from cron.job where jobname = 'ticketing-release-expired-holds'), 'Cleanup runs every minute via pg_cron');

-- Waiting room on "City Sessions Demo": capacity 2, four fictional fans ahead.
set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-4000-8000-000000000001', true);
select throws_ok($$select public.reserve_seats('30000000-0000-4000-8000-000000000003',
  array[(select seat_id from public.event_seats where event_id = '30000000-0000-4000-8000-000000000003' and not is_blocked limit 1)])$$,
  'P0001', 'This event is busy. Join the queue to shop for seats.', 'Skipping the queue is refused by the server');
select is(public.join_waiting_room('30000000-0000-4000-8000-000000000003') ->> 'status', 'WAITING', 'Joining puts the fan in line');
select is((public.waiting_room_status('30000000-0000-4000-8000-000000000003') ->> 'position')::int, 3, 'Two fans shop, one is ahead of us');
select is((public.join_waiting_room('30000000-0000-4000-8000-000000000003') ->> 'position')::int, 3, 'Re-joining keeps the fan''s place');
reset role;
select is((select count(*)::int from public.waiting_room_entries where event_id = '30000000-0000-4000-8000-000000000003' and status = 'ADMITTED'), 2, 'Admission never exceeds capacity');
update public.waiting_room_entries set expires_at = now() - interval '1 second'
  where event_id = '30000000-0000-4000-8000-000000000003' and status = 'ADMITTED';
set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-4000-8000-000000000001', true);
select is((public.waiting_room_status('30000000-0000-4000-8000-000000000003') ->> 'position')::int, 1, 'Lapsed shoppers make room: next in line');
reset role;
update public.waiting_room_entries set expires_at = now() - interval '1 second'
  where event_id = '30000000-0000-4000-8000-000000000003' and status = 'ADMITTED';
set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-4000-8000-000000000001', true);
select is(public.waiting_room_status('30000000-0000-4000-8000-000000000003') ->> 'status', 'ADMITTED', 'The fan is admitted in FIFO order');
select lives_ok($$select public.reserve_seats('30000000-0000-4000-8000-000000000003',
  array[(select seat_id from public.event_seats where event_id = '30000000-0000-4000-8000-000000000003' and not is_blocked order by seat_id limit 1)])$$,
  'An admitted fan can hold seats');
select is((select count(*)::int from public.waiting_room_entries), 1, 'Fans read only their own queue entry');
reset role;

-- Organizer RPCs: atomic venue + event creation, analytics.
set local role authenticated;
select set_config('request.jwt.claim.sub', '70000000-0000-4000-8000-000000000002', true);
select throws_ok($$select public.save_venue(null, '{"name":"Fan Venue","city":"Manila","address":"1 Street","description":"",
  "sections":[{"name":"Main","rows":["A"],"seatsPerRow":2,"defaultPrice":100}]}')$$, '42501', null, 'Customers cannot create venues or workspaces');
select is((public.organizer_analytics() ->> 'revenue')::bigint, 0::bigint, 'Customers see no organizer revenue');
reset role;
-- Expected revenue, computed as the owner role: organizers cannot (and should
-- not) read fans' orders row by row, only the aggregate.
create temp table fx_revenue as select sum(total_minor)::bigint as v from public.orders;
grant select on fx_revenue to public;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select lives_ok($$insert into fx_ids select 'v1', public.save_venue(null, '{"name":"Test Arena","city":"Manila","address":"1 Test Street","description":"Test",
  "sections":[{"name":"Floor","rows":["A","B"],"seatsPerRow":4,"defaultPrice":150000},{"name":"Upper","rows":["C"],"seatsPerRow":3,"defaultPrice":90000}]}')$$,
  'Organizer creates a venue and its seats in one call');
select is((select count(*)::int from public.seats where venue_id = (select id from fx_ids where name = 'v1')), 11, 'Venue seats match the layout');
select is((select capacity from public.venues where id = (select id from fx_ids where name = 'v1')), 11, 'Capacity is derived from the layout');
select throws_ok($$select public.save_venue(null, '{"name":"Bad","city":"X","address":"1","sections":[{"name":"S","rows":["a"],"seatsPerRow":2,"defaultPrice":1}]}')$$,
  'P0001', null, 'Invalid row labels are rejected');
select lives_ok($$insert into fx_ids select 'e1', public.save_event(null, jsonb_build_object('title','Test Night','subtitle','Sub','description','A test event description',
  'category','Music','startsAt',(now() + interval '30 days')::text,'venueId',(select id from fx_ids where name = 'v1'),
  'status','PUBLISHED','poster','ink','featured',false,'sectionPrices','{}'::jsonb))$$, 'Organizer creates and publishes an event in one call');
select is((select count(*)::int from public.event_seats where event_id = (select id from fx_ids where name = 'e1')), 11, 'Every seat gets inventory');
select is((select status from public.events where id = (select id from fx_ids where name = 'e1')), 'PUBLISHED', 'The event is published');
select is((select min(price_minor)::bigint from public.price_tiers where event_id = (select id from fx_ids where name = 'e1')), 90000::bigint, 'Section default prices are used');
select throws_ok($$select public.save_venue((select id from fx_ids where name = 'v1'), '{"name":"Test Arena","city":"Manila","address":"1 Test Street","description":"Test",
  "sections":[{"name":"Floor","rows":["A"],"seatsPerRow":4,"defaultPrice":150000}]}')$$, '23514', null, 'A layout with inventory cannot be rewritten');
select is((public.organizer_analytics() ->> 'ticketsSold')::int, 2, 'Analytics counts tickets sold for the organizer''s events');
select is((public.organizer_analytics() ->> 'revenue')::bigint, (select v from fx_revenue), 'Analytics revenue matches orders');
select ok((select v from fx_revenue) > 0, 'The revenue fixture is not empty');
select is((select count(*)::int from public.orders), 0, 'Organizers cannot read fans'' orders row by row');
reset role;

select * from finish();
rollback;
