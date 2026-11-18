-- Concurrency Lab: lease, bot impersonation, reset and self-audit. Concurrency
-- itself is exercised over HTTP by scripts/concurrency-test.mjs; this file
-- checks the rules sequentially. One rolled-back transaction (now() is fixed,
-- so the cool-down is skipped by moving last_finished_at as the owner).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

create temp table fx (name text primary key, value text);
grant select, insert, update on fx to public;
create function pg_temp.fx(p text) returns text language sql stable as $$ select value from fx where name = p $$;
create function pg_temp.lab_seat(p_row text, p_number text) returns uuid language sql stable as
  $$ select md5('lab-seat-' || p_row || '-' || p_number)::uuid $$;
grant execute on function pg_temp.fx(text), pg_temp.lab_seat(text, text) to public;

select ok((select is_sandbox from public.events where slug = 'concurrency-lab'), 'The lab event is a sandbox');
select ok((select is_sandbox from public.venues where slug = 'lab-hall'), 'The lab venue is a sandbox');
select is((select count(*)::int from auth.users where id in (select ticketing_private.lab_bot(n) from generate_series(1, 100) n)
  and email is null and encrypted_password is null), 100, '100 lab bots exist with no email or password');

-- Browsers may read the scoreboard but never drive the lab.
set local role anon;
select is(public.lab_overview() ->> 'eventSlug', 'concurrency-lab', 'Anyone can read the lab overview');
select throws_ok($$select public.lab_begin('same-seat', 5)$$, '42501', null, 'Anonymous visitors cannot start runs');
reset role;
set local role authenticated;
select throws_ok($$select public.lab_begin('same-seat', 5)$$, '42501', null, 'Signed-in fans cannot start runs');
select throws_ok($$select public.lab_reserve(gen_random_uuid(), 1, '{}'::uuid[])$$, '42501', null, 'Fans cannot act as bots');
reset role;

-- Run 1: same seat.
set local role service_role;
select throws_ok($$select public.lab_begin('nope', 5)$$, 'P0001', 'Choose a scenario and 2 to 100 bots.', 'Unknown scenarios are rejected');
insert into fx select 'run1', public.lab_begin('same-seat', 3) ->> 'runId';
select is(jsonb_array_length(public.lab_overview() -> 'recent'), 0, 'Unfinished runs are not listed');
select ok((public.lab_overview() ->> 'running')::boolean, 'The overview shows a run in progress');
select throws_ok($$select public.lab_begin('same-seat', 3)$$, 'P0001',
  'Someone else is running the lab right now. Try again in a few seconds.', 'Only one run at a time');
insert into fx select 'hold1', public.lab_reserve(pg_temp.fx('run1')::uuid, 1, array[pg_temp.lab_seat('A', '1')])::text;
select throws_ok(format($$select public.lab_reserve(%L, 2, array[%L::uuid])$$, pg_temp.fx('run1'), pg_temp.lab_seat('A', '1')),
  'P0001', 'One or more seats were just taken. Refresh availability and choose again.', 'A second bot cannot take the same seat');
select throws_ok(format($$select public.lab_reserve(gen_random_uuid(), 2, array[%L::uuid])$$, pg_temp.lab_seat('A', '2')),
  'P0001', 'This lab run is not active.', 'Bots act only inside the active run');
select throws_ok(format($$select public.lab_reserve(%L, 101, array[%L::uuid])$$, pg_temp.fx('run1'), pg_temp.lab_seat('A', '2')),
  'P0001', 'Unknown lab bot.', 'Only the 100 lab bots exist');
select throws_ok(format($$select public.lab_reserve(%L, 2, array['30000000-0000-4000-8000-000000000001'::uuid])$$, pg_temp.fx('run1')),
  'P0001', 'One or more seats were just taken. Refresh availability and choose again.', 'Bots cannot touch seats outside the sandbox');
reset role;
select is((select user_id from public.reservations where id = pg_temp.fx('hold1')::uuid), ticketing_private.lab_bot(1), 'The hold belongs to bot 1');
set local role service_role;
select ok((public.lab_finish(pg_temp.fx('run1')::uuid, '{"attempts":2,"winners":1}') ->> 'passed')::boolean, 'Same-seat run passes the audit');
select throws_ok($$select public.lab_begin('same-seat', 3)$$, 'P0001', 'The lab is cooling down. Try again in a few seconds.', 'Runs cool down');
reset role;
update ticketing_private.lab_state set last_finished_at = '-infinity';

-- Run 2: duplicate webhooks. The new run resets the hold from run 1.
set local role service_role;
insert into fx select 'run2', public.lab_begin('webhooks', 4) ->> 'runId';
select is((select count(*)::int from public.reservations r join public.events e on e.id = r.event_id where e.slug = 'concurrency-lab'), 0,
  'Starting a run resets the sandbox');
insert into fx select 'hold2', public.lab_reserve(pg_temp.fx('run2')::uuid, 1, array[pg_temp.lab_seat('B', '1'), pg_temp.lab_seat('B', '2')])::text;
insert into fx select 'pay2', public.lab_start_payment(pg_temp.fx('run2')::uuid, 1, pg_temp.fx('hold2')::uuid) ->> 'paymentId';
insert into fx select 'order2', public.complete_payment(pg_temp.fx('pay2')::uuid, 'APPROVED', 'sim_lab', '4242') ->> 'orderId';
select is(public.complete_payment(pg_temp.fx('pay2')::uuid, 'APPROVED', 'sim_lab', '4242') ->> 'orderId', pg_temp.fx('order2'), 'Webhook replay returns the same order');
select is(public.complete_payment(pg_temp.fx('pay2')::uuid, 'APPROVED', 'sim_lab', '4242') ->> 'orderId', pg_temp.fx('order2'), 'And again');
insert into fx select 'audit2', public.lab_finish(pg_temp.fx('run2')::uuid, '{"attempts":3}')::text;
select ok((pg_temp.fx('audit2')::jsonb ->> 'passed')::boolean, 'Webhook run passes the audit');
select is((pg_temp.fx('audit2')::jsonb ->> 'orders')::int, 1, 'Audit finds exactly one order');
select is((pg_temp.fx('audit2')::jsonb ->> 'tickets')::int, 2, 'Audit finds one ticket per seat');
reset role;
update ticketing_private.lab_state set last_finished_at = '-infinity';

-- Run 3: door race. Two gates, one admission.
set local role service_role;
insert into fx select 'run3', public.lab_begin('door', 2) ->> 'runId';
select is((select count(*)::int from public.tickets t join public.events e on e.id = t.event_id where e.slug = 'concurrency-lab'), 0,
  'Starting a run deletes sandbox tickets');
insert into fx select 'hold3', public.lab_reserve(pg_temp.fx('run3')::uuid, 1, array[pg_temp.lab_seat('C', '1')])::text;
insert into fx select 'pay3', public.lab_start_payment(pg_temp.fx('run3')::uuid, 1, pg_temp.fx('hold3')::uuid) ->> 'paymentId';
insert into fx select 'order3', public.complete_payment(pg_temp.fx('pay3')::uuid, 'APPROVED', 'sim_lab', '4242') ->> 'orderId';
insert into fx select 'ticket3', id::text from public.tickets where order_id = pg_temp.fx('order3')::uuid;
select is(public.lab_scan(pg_temp.fx('run3')::uuid, pg_temp.fx('ticket3')::uuid, 'Gate A') ->> 'result', 'ADMITTED', 'Gate A admits');
select is(public.lab_scan(pg_temp.fx('run3')::uuid, pg_temp.fx('ticket3')::uuid, 'Gate B') ->> 'result', 'ALREADY_USED', 'Gate B refuses');
select ok((public.lab_finish(pg_temp.fx('run3')::uuid, '{"attempts":2}') ->> 'passed')::boolean, 'Door run passes the audit');
select is((public.lab_overview() -> 'totals' ->> 'runs')::int, 3, 'The scoreboard counts runs');
select is((public.lab_overview() -> 'totals' ->> 'violations')::int, 0, 'No violations recorded');
select is(jsonb_array_length(public.lab_overview() -> 'recent'), 3, 'Finished runs are listed');
reset role;

-- The reset can only ever touch the sandbox.
select throws_ok($$select ticketing_private.lab_reset('30000000-0000-4000-8000-000000000001')$$, 'P0001',
  'Only the sandbox event can be reset.', 'Real events can never be reset');

select * from finish();
rollback;
