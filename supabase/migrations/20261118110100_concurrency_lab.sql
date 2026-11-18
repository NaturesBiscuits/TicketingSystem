-- Concurrency Lab: a public, self-serve proof of the booking guarantees.
--
-- A visitor presses "send 50 fans at seat A1". The Next.js server route fires
-- that many requests at once against THIS database, each one acting as a
-- different credential-less lab bot, through the real reserve_seats /
-- start_payment / complete_payment / redeem_ticket code paths: nothing is
-- simulated except the people. Afterwards the database itself audits the
-- sandbox event (no seat in two holds, no partial holds, one order per
-- payment, one ticket per seat, one admission per ticket) and stores the run.
--
-- Isolation
-- * Bots may only act on the sandbox event (events.is_sandbox), which is
--   hidden from the public catalogue. Every run resets that event first.
-- * One run at a time: a lease row (lab_state) is taken with FOR UPDATE, and a
--   short cool-down follows each run, so visitors cannot stack runs.
-- * Every lab_* function that acts is service_role only (the server route);
--   browsers can only read the public overview.
-- The sandbox venue, event and bots are data, created by supabase/lab-catalog.sql.

alter table public.events add column is_sandbox boolean not null default false;
alter table public.venues add column is_sandbox boolean not null default false;

create table ticketing_private.lab_runs (
  id uuid primary key default gen_random_uuid(),
  scenario text not null check (scenario in ('same-seat', 'overlap', 'webhooks', 'door')),
  bots integer not null check (bots between 2 and 100),
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  -- What the runner observed (attempts, winners, latency) ...
  summary jsonb,
  -- ... and what the database found when it audited itself afterwards.
  verification jsonb,
  passed boolean
);
create index lab_runs_recent on ticketing_private.lab_runs(started_at desc);

create table ticketing_private.lab_state (
  singleton boolean primary key default true check (singleton),
  event_id uuid not null references public.events(id) on delete cascade,
  run_id uuid references ticketing_private.lab_runs(id) on delete set null,
  lease_until timestamptz not null default '-infinity',
  last_finished_at timestamptz not null default '-infinity',
  total_runs bigint not null default 0,
  total_attempts bigint not null default 0,
  total_violations bigint not null default 0
);
revoke all on ticketing_private.lab_runs, ticketing_private.lab_state from public, anon, authenticated;

create function ticketing_private.lab_bot(p_bot integer)
returns uuid language sql immutable set search_path = '' as $$
  select pg_catalog.md5('lab-bot-' || p_bot)::uuid;
$$;
revoke all on function ticketing_private.lab_bot(integer) from public;

-- Wipe the sandbox event back to "every seat free". Children first.
create function ticketing_private.lab_reset(p_event_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.events where id = p_event_id and is_sandbox) then
    perform ticketing_private.fail('INVALID_REQUEST', 'Only the sandbox event can be reset.');
  end if;
  delete from public.ticket_scans where event_id = p_event_id;
  delete from public.tickets where event_id = p_event_id;
  delete from public.orders where event_id = p_event_id;
  update public.event_seats set status = 'AVAILABLE', reservation_id = null, held_until = null
    where event_id = p_event_id and status <> 'AVAILABLE';
  delete from public.payments where reservation_id in (
    select id from public.reservations where event_id = p_event_id);
  delete from public.reservations where event_id = p_event_id;
end;
$$;
revoke all on function ticketing_private.lab_reset(uuid) from public;

-- Checks the caller's run holds the lease, then impersonates one bot for the
-- rest of THIS transaction only (auth.uid() reads these settings). Returns the
-- sandbox event id.
create function ticketing_private.lab_act_as(p_run uuid, p_bot integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare s ticketing_private.lab_state%rowtype; bot uuid;
begin
  select * into s from ticketing_private.lab_state;
  if not found or s.run_id is distinct from p_run or s.lease_until <= now() then
    perform ticketing_private.fail('INVALID_REQUEST', 'This lab run is not active.');
  end if;
  if p_bot is null or p_bot not between 1 and 100 then
    perform ticketing_private.fail('INVALID_REQUEST', 'Unknown lab bot.');
  end if;
  bot := ticketing_private.lab_bot(p_bot);
  perform pg_catalog.set_config('request.jwt.claim.sub', bot::text, true);
  perform pg_catalog.set_config('request.jwt.claims',
    pg_catalog.jsonb_build_object('sub', bot, 'role', 'authenticated')::text, true);
  return s.event_id;
end;
$$;
revoke all on function ticketing_private.lab_act_as(uuid, integer) from public;

-- The database auditing itself. Every number except the counts must be 0.
create function ticketing_private.lab_verify(p_event_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'heldSeats', (select count(*) from public.event_seats
      where event_id = p_event_id and status = 'HELD' and held_until > now()),
    'soldSeats', (select count(*) from public.event_seats
      where event_id = p_event_id and status = 'SOLD'),
    'activeHolds', (select count(*) from public.reservations
      where event_id = p_event_id and status = 'ACTIVE' and expires_at > now()),
    'orders', (select count(*) from public.orders where event_id = p_event_id),
    'tickets', (select count(*) from public.tickets where event_id = p_event_id),
    'successfulPayments', (select count(*) from public.payments p
      join public.reservations r on r.id = p.reservation_id
      where r.event_id = p_event_id and p.status = 'SUCCEEDED'),
    'admissions', (select count(*) from public.ticket_scans
      where event_id = p_event_id and result = 'ADMITTED'),
    -- Invariants:
    'seatsInTwoHolds', (select count(*) from (
      select i.seat_id from public.reservation_items i
      join public.reservations r on r.id = i.reservation_id
      where r.event_id = p_event_id and r.status in ('ACTIVE', 'CONFIRMED')
      group by i.seat_id having count(*) > 1) x),
    'partialHolds', (select count(*) from public.reservations r
      where r.event_id = p_event_id and r.status = 'ACTIVE'
        and (select count(*) from public.reservation_items i where i.reservation_id = r.id)
         <> (select count(*) from public.event_seats es
             where es.reservation_id = r.id and es.status = 'HELD')),
    'duplicateTickets', (select count(*) - count(distinct seat_id) from public.tickets
      where event_id = p_event_id),
    'extraOrders', (select coalesce(sum(n - 1), 0) from (
      select count(*) n from public.orders where event_id = p_event_id
      group by reservation_id) x),
    'doubleAdmissions', (select count(*) from (
      select ticket_id from public.ticket_scans
      where event_id = p_event_id and result = 'ADMITTED'
      group by ticket_id having count(*) > 1) x));
$$;
revoke all on function ticketing_private.lab_verify(uuid) from public;

-- Start a run: take the lease, reset the sandbox, list its seats.
create function public.lab_begin(p_scenario text, p_bots integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s ticketing_private.lab_state%rowtype; run uuid;
begin
  if p_scenario is null or p_scenario not in ('same-seat', 'overlap', 'webhooks', 'door')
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

-- One bot's attempt, through the real booking functions.
create function public.lab_reserve(p_run uuid, p_bot integer, p_seat_ids uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  return public.reserve_seats(ticketing_private.lab_act_as(p_run, p_bot), p_seat_ids);
end;
$$;

create function public.lab_start_payment(p_run uuid, p_bot integer, p_reservation_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform ticketing_private.lab_act_as(p_run, p_bot);
  return public.start_payment(p_reservation_id, 'lab-' || p_run::text || '-' || p_reservation_id::text);
end;
$$;

-- A door scanner at p_gate presents the ticket's real pass code.
create function public.lab_scan(p_run uuid, p_ticket_id uuid, p_gate text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ev uuid; code text;
begin
  ev := ticketing_private.lab_act_as(p_run, 1);
  select 'TKT1.' || id::text || '.' || check_in_secret into code
    from public.tickets where id = p_ticket_id and event_id = ev;
  return ticketing_private.redeem_ticket(ev, code, p_gate, null);
end;
$$;

-- Finish: audit, record, release the lease.
create function public.lab_finish(p_run uuid, p_summary jsonb)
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

revoke all on function public.lab_begin(text, integer), public.lab_reserve(uuid, integer, uuid[]),
  public.lab_start_payment(uuid, integer, uuid), public.lab_scan(uuid, uuid, text),
  public.lab_finish(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.lab_begin(text, integer), public.lab_reserve(uuid, integer, uuid[]),
  public.lab_start_payment(uuid, integer, uuid), public.lab_scan(uuid, uuid, text),
  public.lab_finish(uuid, jsonb) to service_role;

-- Public scoreboard for the lab page.
create function public.lab_overview()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object(
      'ready', true,
      'eventId', s.event_id,
      'eventSlug', e.slug,
      'running', s.lease_until > now(),
      'totals', jsonb_build_object('runs', s.total_runs, 'attempts', s.total_attempts,
        'violations', s.total_violations),
      'recent', coalesce((select jsonb_agg(jsonb_build_object(
          'id', r.id, 'scenario', r.scenario, 'bots', r.bots, 'startedAt', r.started_at,
          'passed', r.passed, 'attempts', r.summary->'attempts', 'winners', r.summary->'winners',
          'p95Ms', r.summary->'p95Ms') order by r.started_at desc)
        from (select * from ticketing_private.lab_runs where finished_at is not null
          order by started_at desc limit 8) r), '[]'::jsonb))
    from ticketing_private.lab_state s join public.events e on e.id = s.event_id),
    jsonb_build_object('ready', false));
$$;
revoke all on function public.lab_overview() from public;
grant execute on function public.lab_overview() to anon, authenticated, service_role;
