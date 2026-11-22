-- Concurrency Lab: the group seating race ("groups").
--
-- A crowd of lab bots, each booking for a party of 1 to 4, asks for seats that
-- overlap, all at the same instant, through the real reserve_seats. Holds are
-- all or nothing, so each bot gets its whole group or nothing at all. The
-- server route then gives every bot that lost the seat planner's best
-- suggestion (the same code the booking page runs in the browser) and races
-- those bots again, for up to three rounds.
--
-- The database side is small: accept the scenario and audit it. The audit is
-- the existing one (no seat in two holds, no half-held group) plus "at least
-- one group was seated, and every live hold covers at least one seat".

alter table ticketing_private.lab_runs drop constraint lab_runs_scenario_check;
alter table ticketing_private.lab_runs add constraint lab_runs_scenario_check
  check (scenario in ('same-seat', 'overlap', 'webhooks', 'door', 'groups'));

-- Same as before, with 'groups' accepted.
create or replace function public.lab_begin(p_scenario text, p_bots integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s ticketing_private.lab_state%rowtype; run uuid;
begin
  if p_scenario is null or p_scenario not in ('same-seat', 'overlap', 'webhooks', 'door', 'groups')
      or p_bots is null or p_bots not between 2 and 100 then
    perform ticketing_private.fail('INVALID_REQUEST', 'Choose a scenario and 2 to 100 bots.');
  end if;
  select * into s from ticketing_private.lab_state for update;
  if not found then
    perform ticketing_private.fail('NOT_FOUND', 'The Concurrency Lab is not set up on this database.');
  end if;
  if s.lease_until > now() then
    perform ticketing_private.fail('LAB_BUSY', 'Someone else is running the lab right now. Try again in a few seconds.');
  end if;
  if s.last_finished_at > now() - interval '3 seconds' then
    perform ticketing_private.fail('LAB_BUSY', 'The lab is cooling down. Try again in a few seconds.');
  end if;
  perform ticketing_private.lab_reset(s.event_id);
  insert into ticketing_private.lab_runs (scenario, bots) values (p_scenario, p_bots)
    returning id into run;
  update ticketing_private.lab_state set run_id = run, lease_until = now() + interval '30 seconds'
    where singleton; -- explicit WHERE: the API's pg_safeupdate rejects bare UPDATEs
  return jsonb_build_object('runId', run, 'eventId', s.event_id,
    'seats', (select jsonb_agg(jsonb_build_object('seatId', st.id, 'row', st.row_label,
        'number', st.seat_number) order by st.row_label, st.x_position)
      from public.event_seats es join public.seats st on st.id = es.seat_id
      where es.event_id = s.event_id and not es.is_blocked));
end;
$$;

-- Same as before, with the expected outcome of a group race.
create or replace function public.lab_finish(p_run uuid, p_summary jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s ticketing_private.lab_state%rowtype; r ticketing_private.lab_runs%rowtype;
  v jsonb; violations bigint; expected boolean;
begin
  select * into s from ticketing_private.lab_state for update;
  if not found or s.run_id is distinct from p_run then
    perform ticketing_private.fail('INVALID_REQUEST', 'This lab run is not active.');
  end if;
  select * into r from ticketing_private.lab_runs where id = p_run;
  v := ticketing_private.lab_verify(s.event_id);
  violations := (v->>'seatsInTwoHolds')::bigint + (v->>'partialHolds')::bigint
    + (v->>'duplicateTickets')::bigint + (v->>'extraOrders')::bigint
    + (v->>'doubleAdmissions')::bigint;
  -- Scenario-specific outcomes the database can confirm on its own.
  expected := case r.scenario
    when 'same-seat' then (v->>'activeHolds')::int = 1 and (v->>'heldSeats')::int = 1
    when 'overlap' then (v->>'activeHolds')::int >= 1
    when 'webhooks' then (v->>'orders')::int = 1 and (v->>'successfulPayments')::int = 1
      and (v->>'tickets')::int = (v->>'soldSeats')::int
    when 'door' then (v->>'admissions')::int = 1
    when 'groups' then (v->>'activeHolds')::int >= 1
      and (v->>'heldSeats')::int >= (v->>'activeHolds')::int
  end;
  v := v || jsonb_build_object('violations', violations, 'expectedOutcome', expected);
  update ticketing_private.lab_runs
    set finished_at = clock_timestamp(), summary = p_summary, verification = v,
        passed = violations = 0 and expected
  where id = p_run;
  update ticketing_private.lab_state
    set run_id = null, lease_until = '-infinity', last_finished_at = now(),
        total_runs = total_runs + 1,
        total_attempts = total_attempts + coalesce((p_summary->>'attempts')::bigint, 0),
        total_violations = total_violations + violations
  where singleton;
  -- Keep the history short; the totals above keep counting.
  delete from ticketing_private.lab_runs where id in (
    select id from ticketing_private.lab_runs order by started_at desc offset 200);
  return v || jsonb_build_object('passed', violations = 0 and expected);
end;
$$;
