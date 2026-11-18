-- Step 5: ticket passes and door check-in. One rolled-back transaction.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id, aud, role, raw_user_meta_data) values
  ('71000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', '{"name":"Door Fan"}'),
  ('71000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', '{"name":"Other Fan"}');
create temp table fx (name text primary key, value text);
grant select, insert, update on fx to public;
create function pg_temp.fx(p text) returns text language sql stable as $$ select value from fx where name = p $$;

-- A fan buys one seat on the seeded After Hours Demo event.
insert into fx select 'seat', seat_id::text from public.event_seats
  where event_id = '30000000-0000-4000-8000-000000000001' and not is_blocked and status = 'AVAILABLE'
  order by seat_id limit 1;
set local role authenticated;
select set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000001', true);
insert into fx select 'hold', public.reserve_seats('30000000-0000-4000-8000-000000000001', array[pg_temp.fx('seat')::uuid])::text;
insert into fx select 'payment', public.start_payment(pg_temp.fx('hold')::uuid, 'door-fan-key-01') ->> 'paymentId';
reset role;
set local role service_role;
select is(public.complete_payment(pg_temp.fx('payment')::uuid, 'APPROVED', 'sim_door', '4242') ->> 'status', 'SUCCEEDED', 'Fixture ticket is paid');
reset role;
insert into fx select 'ticket', id::text from public.tickets where seat_id = pg_temp.fx('seat')::uuid
  and event_id = '30000000-0000-4000-8000-000000000001';

-- The pass belongs to its owner only.
set local role authenticated;
select set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000001', true);
insert into fx select 'code', public.get_ticket_pass(pg_temp.fx('ticket')::uuid) ->> 'code';
select matches(pg_temp.fx('code'), '^TKT1\.' || pg_temp.fx('ticket') || '\.[0-9a-f]{32}$', 'Owner gets a TKT1 pass code for the ticket');
select is(public.get_ticket_pass(pg_temp.fx('ticket')::uuid) ->> 'status', 'VALID', 'A new pass is VALID');
select throws_ok($$select check_in_secret from public.tickets$$, '42501', null, 'Fans cannot read the secret column directly');
select throws_ok($$update public.tickets set status = 'USED'$$, '42501', null, 'Fans cannot mark tickets used');
select throws_ok(format($$select public.check_in_ticket('30000000-0000-4000-8000-000000000001', %L, 'Gate A')$$, pg_temp.fx('code')),
  'P0001', 'You can only scan tickets for your own events.', 'Fans cannot scan tickets, even their own');
select is((select count(*)::int from public.ticket_scans), 0, 'Fans cannot read the scan log');
select set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000002', true);
select throws_ok(format($$select public.get_ticket_pass(%L)$$, pg_temp.fx('ticket')), 'P0001', 'Ticket not found.', 'Another fan cannot fetch the pass');
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(format($$select public.get_ticket_pass(%L)$$, pg_temp.fx('ticket')), '42501', null, 'Anonymous visitors cannot fetch passes');
select throws_ok($$select public.check_in_ticket('30000000-0000-4000-8000-000000000001', 'x', 'Gate A')$$, '42501', null, 'Anonymous visitors cannot scan');
reset role;

-- Door staff (the seeded organizer owner) scan at two gates.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select is(public.check_in_ticket('30000000-0000-4000-8000-000000000001', pg_temp.fx('code'), 'Gate A') ->> 'result', 'ADMITTED', 'First scan admits the fan');
select is(public.check_in_ticket('30000000-0000-4000-8000-000000000001', pg_temp.fx('code'), 'Gate B') ->> 'result', 'ALREADY_USED', 'Second scan at another gate is refused');
select is(public.check_in_ticket('30000000-0000-4000-8000-000000000001', pg_temp.fx('code'), 'Gate B') ->> 'usedGate', 'Gate A', 'The refusal says where the ticket was used');
select is(public.check_in_ticket('30000000-0000-4000-8000-000000000001',
  regexp_replace(pg_temp.fx('code'), '\.[0-9a-f]{32}$', '.' || repeat('0', 32)), 'Gate A') ->> 'result', 'INVALID', 'A forged secret is INVALID');
select is(public.check_in_ticket('30000000-0000-4000-8000-000000000001', 'not a ticket', 'Gate A') ->> 'result', 'INVALID', 'Garbage is INVALID');
select is(public.check_in_ticket('30000000-0000-4000-8000-000000000001', 'not a ticket', 'Gate A') ->> 'ticketId', null, 'INVALID reveals no ticket');
select is(public.check_in_ticket('30000000-0000-4000-8000-000000000003', pg_temp.fx('code'), 'Gate A') ->> 'result', 'WRONG_EVENT', 'A pass for another event is refused');
select throws_ok(format($$select public.check_in_ticket('30000000-0000-4000-8000-000000000001', %L, '  ')$$, pg_temp.fx('code')),
  'P0001', 'Name the gate you are scanning at.', 'A gate name is required');
select is((public.event_check_in_summary('30000000-0000-4000-8000-000000000001') ->> 'checkedIn')::int, 1, 'Summary counts one check-in');
select is((public.event_check_in_summary('30000000-0000-4000-8000-000000000001') ->> 'refused')::int, 5, 'Summary counts the refused scans');
select is(jsonb_array_length(public.event_check_in_summary('30000000-0000-4000-8000-000000000001') -> 'recent'), 6, 'Summary lists recent scans');
select is((select count(*)::int from public.ticket_scans where event_id = '30000000-0000-4000-8000-000000000001'), 6, 'Staff read their event''s scan log');
reset role;

-- The fan sees where they were checked in.
set local role authenticated;
select set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000001', true);
select is((select status from public.tickets where id = pg_temp.fx('ticket')::uuid), 'USED', 'The fan''s ticket is now USED');
select is((select checked_in_gate from public.tickets where id = pg_temp.fx('ticket')::uuid), 'Gate A', 'The fan sees the gate');
select set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000002', true);
select throws_ok($$select public.event_check_in_summary('30000000-0000-4000-8000-000000000001')$$, 'P0001',
  'You can only view check-in for your own events.', 'Fans cannot read the door summary');
reset role;

-- The state check makes a half-checked-in ticket unrepresentable.
select throws_ok(format($$update public.tickets set checked_in_gate = null where id = %L$$, pg_temp.fx('ticket')), '23514', null,
  'A USED ticket must record its gate');

select * from finish();
rollback;
