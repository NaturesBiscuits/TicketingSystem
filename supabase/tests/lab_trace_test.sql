-- Concurrency Lab trace and limits: the traced wrappers report what Postgres
-- saw without changing what the wrapped functions do; lab_begin_visitor caps
-- runs per visitor and site-wide. All service_role only. One rolled-back
-- transaction (now() is fixed, so time windows don't move during the test).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

create temp table fx (name text primary key, value text);
grant select, insert on fx to public;
create function pg_temp.fx(p text) returns text language sql stable as $$ select value from fx where name = p $$;
create function pg_temp.lab_seat(p_row text, p_number text) returns uuid language sql stable as
  $$ select md5('lab-seat-' || p_row || '-' || p_number)::uuid $$;
grant execute on function pg_temp.fx(text), pg_temp.lab_seat(text, text) to public;

-- Browsers can never call them.
set local role anon;
select throws_ok($$select public.lab_reserve_traced(gen_random_uuid(), 1, '{}'::uuid[])$$, '42501', null, 'Anonymous visitors cannot drive traced bots');
select throws_ok($$select public.lab_snapshot(gen_random_uuid())$$, '42501', null, 'Anonymous visitors cannot read the snapshot');
reset role;
set local role authenticated;
select throws_ok($$select public.lab_webhook_traced(gen_random_uuid(), gen_random_uuid(), 1)$$, '42501', null, 'Fans cannot send lab webhooks');
select throws_ok($$select public.lab_scan_traced(gen_random_uuid(), gen_random_uuid(), 'Gate A')$$, '42501', null, 'Fans cannot scan as the lab');
reset role;

-- Same seat: the winner and the refusal both come back as data.
set local role service_role;
insert into fx select 'run1', public.lab_begin('same-seat', 2) ->> 'runId';
insert into fx select 'win', public.lab_reserve_traced(pg_temp.fx('run1')::uuid, 1, array[pg_temp.lab_seat('A', '1')])::text;
insert into fx select 'lose', public.lab_reserve_traced(pg_temp.fx('run1')::uuid, 2, array[pg_temp.lab_seat('A', '1')])::text;
select ok((pg_temp.fx('win')::jsonb ->> 'ok')::boolean, 'The first bot gets the seat');
select isnt(pg_temp.fx('win')::jsonb ->> 'reservationId', null, 'The winner gets a reservation id');
select is((pg_temp.fx('win')::jsonb ->> 'pid')::int, pg_backend_pid(), 'The trace names the backend that served the call');
select isnt(pg_temp.fx('win')::jsonb ->> 'xid', null, 'A call that wrote has a transaction id');
select ok((pg_temp.fx('win')::jsonb ->> 'finishedMs')::numeric >= (pg_temp.fx('win')::jsonb ->> 'startedMs')::numeric,
  'Start and finish come from the database clock, in order');
select is(pg_temp.fx('lose')::jsonb ->> 'ok', 'false', 'The second bot is refused');
select is(pg_temp.fx('lose')::jsonb ->> 'code', 'SEAT_UNAVAILABLE', 'The refusal carries the error code');
select is(pg_temp.fx('lose')::jsonb ->> 'message', 'One or more seats were just taken. Refresh availability and choose again.',
  'and the database''s message');
select throws_ok(format($$select public.lab_snapshot(%L)$$, gen_random_uuid()), 'P0001', 'This lab run is not active.',
  'The snapshot is only for the active run');
select is(public.lab_snapshot(pg_temp.fx('run1')::uuid) -> 'seats',
  '[{"seat": "A1", "status": "HELD", "holder": "bot 1"}]'::jsonb, 'The snapshot shows seat A1 held by bot 1, and nothing else');
reset role;
select is((select count(*)::int from public.reservations where user_id = ticketing_private.lab_bot(2)), 0,
  'The refused call left nothing behind');
set local role service_role;
select ok((public.lab_finish(pg_temp.fx('run1')::uuid, '{"attempts":2,"winners":1}') ->> 'passed')::boolean, 'The run passes the audit');
reset role;
update ticketing_private.lab_state set last_finished_at = '-infinity';

-- Webhooks: duplicates return the same order; non-sandbox payments are refused.
set local role service_role;
insert into fx select 'run2', public.lab_begin('webhooks', 2) ->> 'runId';
insert into fx select 'hold2', public.lab_reserve(pg_temp.fx('run2')::uuid, 1, array[pg_temp.lab_seat('C', '1'), pg_temp.lab_seat('C', '2')])::text;
insert into fx select 'pay2', public.lab_start_payment(pg_temp.fx('run2')::uuid, 1, pg_temp.fx('hold2')::uuid) ->> 'paymentId';
insert into fx select 'hook1', public.lab_webhook_traced(pg_temp.fx('run2')::uuid, pg_temp.fx('pay2')::uuid, 1)::text;
insert into fx select 'hook2', public.lab_webhook_traced(pg_temp.fx('run2')::uuid, pg_temp.fx('pay2')::uuid, 2)::text;
select is(pg_temp.fx('hook1')::jsonb -> 'result' ->> 'status', 'SUCCEEDED', 'The first delivery settles the payment');
select is(pg_temp.fx('hook2')::jsonb -> 'result' ->> 'orderId', pg_temp.fx('hook1')::jsonb -> 'result' ->> 'orderId',
  'A duplicate delivery returns the same order');
select is(public.lab_webhook_traced(pg_temp.fx('run2')::uuid, gen_random_uuid(), 3) ->> 'code', 'NOT_FOUND',
  'Lab webhooks cannot reach payments outside the sandbox');
select is(jsonb_array_length(public.lab_snapshot(pg_temp.fx('run2')::uuid) -> 'orders'), 1, 'The snapshot shows one order');
select is((public.lab_snapshot(pg_temp.fx('run2')::uuid) -> 'orders' -> 0 ->> 'tickets')::int, 2, 'with a ticket per seat');
select ok((public.lab_finish(pg_temp.fx('run2')::uuid, '{"attempts":2}') ->> 'passed')::boolean, 'The webhook run passes the audit');
reset role;
update ticketing_private.lab_state set last_finished_at = '-infinity';

-- Door: one admission, the second scan learns where the fan went in.
set local role service_role;
insert into fx select 'run3', public.lab_begin('door', 2) ->> 'runId';
insert into fx select 'hold3', public.lab_reserve(pg_temp.fx('run3')::uuid, 1, array[pg_temp.lab_seat('D', '1')])::text;
insert into fx select 'pay3', public.lab_start_payment(pg_temp.fx('run3')::uuid, 1, pg_temp.fx('hold3')::uuid) ->> 'paymentId';
insert into fx select 'order3', public.complete_payment(pg_temp.fx('pay3')::uuid, 'APPROVED', 'sim_lab', '4242') ->> 'orderId';
insert into fx select 'ticket3', id::text from public.tickets where order_id = pg_temp.fx('order3')::uuid;
select is(public.lab_scan_traced(pg_temp.fx('run3')::uuid, pg_temp.fx('ticket3')::uuid, 'Gate A') -> 'result' ->> 'result',
  'ADMITTED', 'Gate A admits');
select is(public.lab_scan_traced(pg_temp.fx('run3')::uuid, pg_temp.fx('ticket3')::uuid, 'Gate B') -> 'result' ->> 'result',
  'ALREADY_USED', 'Gate B refuses');
select is(public.lab_snapshot(pg_temp.fx('run3')::uuid) -> 'scans',
  '[{"gate": "Gate A", "count": 1, "result": "ADMITTED"}, {"gate": "Gate B", "count": 1, "result": "ALREADY_USED"}]'::jsonb,
  'The snapshot shows the door log');
select ok((public.lab_finish(pg_temp.fx('run3')::uuid, '{"attempts":2}') ->> 'passed')::boolean, 'The door run passes the audit');
reset role;

-- Limits: 3 runs per visitor per 10 minutes, 60 runs per hour site-wide.
set local role anon;
select throws_ok($$select public.lab_begin_visitor(repeat('a', 64), 'same-seat', 2)$$, '42501', null,
  'Anonymous visitors cannot start runs directly');
reset role;
set local role authenticated;
select throws_ok($$select public.lab_begin_visitor(repeat('a', 64), 'same-seat', 2)$$, '42501', null,
  'Signed-in fans cannot start runs directly');
reset role;
set local role service_role;
select throws_ok($$select public.lab_begin_visitor('203.0.113.7', 'same-seat', 2)$$, 'P0001', 'Unknown visitor.',
  'Raw addresses are rejected: only hashed visitors are stored');
reset role;

update ticketing_private.lab_state set last_finished_at = '-infinity';
create function pg_temp.race(p_visitor text) returns jsonb language plpgsql as $$
declare b jsonb;
begin
  b := public.lab_begin_visitor(p_visitor, 'same-seat', 2);
  perform public.lab_finish((b ->> 'runId')::uuid, '{"attempts":0}');
  update ticketing_private.lab_state set last_finished_at = '-infinity' where singleton;
  return b;
end $$;
create function pg_temp.refusal(p_visitor text) returns text language plpgsql as $$
declare h text; d text;
begin
  perform pg_temp.race(p_visitor);
  return 'ran';
exception when others then
  get stacked diagnostics h = pg_exception_hint, d = pg_exception_detail;
  return h || ' ' || coalesce(d, '');
end $$;

select is(pg_temp.race(repeat('a', 64)) -> 'quota',
  '{"limit": 3, "remaining": 2, "resetsInSeconds": 600}'::jsonb, 'The first race leaves 2 of 3');
select is((pg_temp.race(repeat('a', 64)) -> 'quota' ->> 'remaining')::int, 1, 'The second leaves 1');
select is((pg_temp.race(repeat('a', 64)) -> 'quota' ->> 'remaining')::int, 0, 'The third leaves none');
select is(pg_temp.refusal(repeat('a', 64)), 'LAB_LIMIT 600', 'A fourth race is refused, with the seconds until the next one');
select throws_ok(format($$select pg_temp.race(%L)$$, repeat('a', 64)), 'P0001',
  'You''ve used your 3 races for now. More unlock shortly.', 'and a message for the visitor');
select is((pg_temp.race(repeat('b', 64)) -> 'quota' ->> 'remaining')::int, 2, 'Other visitors have their own budget');

-- A refused run (here: busy) is not counted.
insert into fx select 'runC', public.lab_begin_visitor(repeat('c', 64), 'same-seat', 2) ->> 'runId';
select is(pg_temp.refusal(repeat('c', 64)), 'LAB_BUSY ', 'A second run while one is going is refused');
select ok((public.lab_finish(pg_temp.fx('runC')::uuid, '{"attempts":0}') ->> 'passed') is not null, 'The run finishes');
update ticketing_private.lab_state set last_finished_at = '-infinity';
select is((select count(*)::int from ticketing_private.lab_visits where visitor = repeat('c', 64)), 1,
  'Only the run that started was counted');

-- Visits older than a day are pruned and never count.
insert into ticketing_private.lab_visits (visitor, at) values
  (repeat('e', 64), now() - interval '2 days'), (repeat('e', 64), now() - interval '2 days'),
  (repeat('e', 64), now() - interval '2 days');
select is((pg_temp.race(repeat('e', 64)) -> 'quota' ->> 'remaining')::int, 2, 'Old visits do not count');
select is((select count(*)::int from ticketing_private.lab_visits where visitor = repeat('e', 64)), 1, 'and are pruned');

-- Site-wide: 60 runs an hour, whoever runs them.
insert into ticketing_private.lab_visits (visitor)
  select md5('v' || n) || md5('w' || n) from generate_series(1, 60 - (select count(*)::int from ticketing_private.lab_visits)) n;
select is(pg_temp.refusal(repeat('f', 64)), 'LAB_LIMIT 3600', 'After 60 runs in an hour the lab pauses for everyone');

select * from finish();
rollback;
