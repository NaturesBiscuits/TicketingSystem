-- Concurrency Lab, group seating race: the scenario is accepted, a bot whose
-- group overlaps a held seat gets nothing at all (no half group), the same bot
-- can then hold the seats it was offered, and the audit passes. The rounds
-- themselves are driven over HTTP by the server route. One rolled-back
-- transaction.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

create temp table fx (name text primary key, value text);
grant select, insert on fx to public;
create function pg_temp.fx(p text) returns text language sql stable as $$ select value from fx where name = p $$;
create function pg_temp.lab_seat(p_row text, p_number text) returns uuid language sql stable as
  $$ select md5('lab-seat-' || p_row || '-' || p_number)::uuid $$;
create function pg_temp.seats(p_row text, variadic p_numbers text[]) returns uuid[] language sql stable as
  $$ select array_agg(md5('lab-seat-' || p_row || '-' || n)::uuid order by n) from unnest(p_numbers) n $$;
grant execute on function pg_temp.fx(text), pg_temp.lab_seat(text, text), pg_temp.seats(text, text[]) to public;

-- Only the server can start a group race.
set local role anon;
select throws_ok($$select public.lab_begin('groups', 6)$$, '42501', null, 'Anonymous visitors cannot start a group race');
reset role;

set local role service_role;
insert into fx select 'run', public.lab_begin('groups', 6) ->> 'runId';
select isnt(pg_temp.fx('run'), null, 'A group race starts');
reset role;
select is((select scenario from ticketing_private.lab_runs where id = pg_temp.fx('run')::uuid), 'groups',
  'The run is recorded as a group race');
select throws_ok($$insert into ticketing_private.lab_runs (scenario, bots) values ('nope', 2)$$, '23514', null,
  'Unknown scenarios still cannot be recorded');
set local role service_role;

-- Round 1. Bot 1, a party of 3, holds A4-A6. Bot 2 (a pair, A6-A7) and bot 3
-- (one seat, A5) overlap it, so they get nothing at all.
insert into fx select 'b1', public.lab_reserve_traced(pg_temp.fx('run')::uuid, 1, pg_temp.seats('A', '4', '5', '6'))::text;
insert into fx select 'b2', public.lab_reserve_traced(pg_temp.fx('run')::uuid, 2, pg_temp.seats('A', '6', '7'))::text;
insert into fx select 'b3', public.lab_reserve_traced(pg_temp.fx('run')::uuid, 3, pg_temp.seats('A', '5'))::text;
select ok((pg_temp.fx('b1')::jsonb ->> 'ok')::boolean, 'The first party of three holds all three seats');
select is(pg_temp.fx('b2')::jsonb ->> 'code', 'SEAT_UNAVAILABLE', 'A pair overlapping it is refused');
select is(pg_temp.fx('b3')::jsonb ->> 'code', 'SEAT_UNAVAILABLE', 'A single seat inside it is refused');
reset role;
select is((select count(*)::int from public.event_seats es join public.events e on e.id = es.event_id
    where e.slug = 'concurrency-lab' and es.status = 'HELD'), 3,
  'The pair did not keep A7: nobody holds half a group');

-- Round 2. The refused bots take the seats they were offered.
set local role service_role;
insert into fx select 'b2again', public.lab_reserve_traced(pg_temp.fx('run')::uuid, 2, pg_temp.seats('A', '7', '8'))::text;
insert into fx select 'b3again', public.lab_reserve_traced(pg_temp.fx('run')::uuid, 3, pg_temp.seats('A', '3'))::text;
select ok((pg_temp.fx('b2again')::jsonb ->> 'ok')::boolean, 'The pair holds its suggested seats, still together');
select ok((pg_temp.fx('b3again')::jsonb ->> 'ok')::boolean, 'The single fan holds the closest free seat');
select is(public.lab_snapshot(pg_temp.fx('run')::uuid) -> 'seats',
  '[{"seat":"A3","status":"HELD","holder":"bot 3"},{"seat":"A4","status":"HELD","holder":"bot 1"},
    {"seat":"A5","status":"HELD","holder":"bot 1"},{"seat":"A6","status":"HELD","holder":"bot 1"},
    {"seat":"A7","status":"HELD","holder":"bot 2"},{"seat":"A8","status":"HELD","holder":"bot 2"}]'::jsonb,
  'The snapshot shows who holds which seat after the rounds');

-- The audit: three groups, six seats, no overlap, no half groups.
insert into fx select 'audit', public.lab_finish(pg_temp.fx('run')::uuid, '{"attempts":5,"winners":3}')::text;
select is((pg_temp.fx('audit')::jsonb ->> 'activeHolds')::int, 3, 'Three groups hold seats');
select is((pg_temp.fx('audit')::jsonb ->> 'seatsInTwoHolds')::int, 0, 'No seat is in two holds');
select is((pg_temp.fx('audit')::jsonb ->> 'partialHolds')::int, 0, 'No group is half-held');
select ok((pg_temp.fx('audit')::jsonb ->> 'expectedOutcome')::boolean, 'The group race outcome is as expected');
select ok((pg_temp.fx('audit')::jsonb ->> 'passed')::boolean, 'The group race passes');
select is(public.lab_overview() -> 'recent' -> 0 ->> 'scenario', 'groups', 'The scoreboard lists the group race');
reset role;

-- An empty group race (nobody seated) does not pass.
update ticketing_private.lab_state set last_finished_at = '-infinity';
set local role service_role;
insert into fx select 'empty', public.lab_begin('groups', 2) ->> 'runId';
select is(public.lab_finish(pg_temp.fx('empty')::uuid, '{"attempts":0}') ->> 'expectedOutcome', 'false',
  'A group race where nobody was seated does not pass');
reset role;

-- The visitor budget covers group races too.
update ticketing_private.lab_state set last_finished_at = '-infinity';
set local role service_role;
select is((public.lab_begin_visitor(repeat('c', 64), 'groups', 8) -> 'quota' ->> 'remaining')::int, 2,
  'A group race uses one of the visitor''s runs');
reset role;

select * from finish();
rollback;
