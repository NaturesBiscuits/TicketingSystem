-- Concurrency Lab: the data behind the database terminal on /lab, and limits
-- on how often the lab can be run.
--
-- Part 1, trace.
-- The plain lab_* functions raise on a refusal, so a refused request returns
-- only an error. These wrappers make the same call inside a savepoint and
-- always return what Postgres itself saw for that request:
-- * the backend process (pid) that served it and its transaction id (xid),
-- * when the call started and finished, by the database's own clock,
-- * the result, or the error code and message it raised.
-- A refused call still rolls back everything it did (the savepoint), exactly
-- as before. The guarantees live in the functions being wrapped; nothing here
-- changes them. service_role only, like the rest of the lab.

create function ticketing_private.lab_trace(p_started timestamptz)
returns jsonb language sql volatile set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'pid', pg_catalog.pg_backend_pid(),
    -- Null when the call wrote nothing (for example a duplicate webhook).
    'xid', pg_catalog.pg_current_xact_id_if_assigned()::text,
    'startedMs', extract(epoch from p_started) * 1000,
    'finishedMs', extract(epoch from pg_catalog.clock_timestamp()) * 1000);
$$;
revoke all on function ticketing_private.lab_trace(timestamptz) from public;

create function public.lab_reserve_traced(p_run uuid, p_bot integer, p_seat_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare started timestamptz := pg_catalog.clock_timestamp(); res uuid; code text; msg text;
begin
  begin
    res := public.lab_reserve(p_run, p_bot, p_seat_ids);
  exception when others then
    get stacked diagnostics code = pg_exception_hint, msg = message_text;
  end;
  return ticketing_private.lab_trace(started) || pg_catalog.jsonb_build_object(
    'ok', res is not null, 'reservationId', res,
    'code', nullif(code, ''), 'message', msg);
end;
$$;

-- One delivery of the gateway's "paid" webhook, for a sandbox payment only.
create function public.lab_webhook_traced(p_run uuid, p_payment_id uuid, p_delivery integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare started timestamptz := pg_catalog.clock_timestamp(); ev uuid; res jsonb; code text; msg text;
begin
  begin
    ev := ticketing_private.lab_act_as(p_run, 1);
    if not exists (select 1 from public.payments p
        join public.reservations r on r.id = p.reservation_id
        where p.id = p_payment_id and r.event_id = ev) then
      perform ticketing_private.fail('NOT_FOUND', 'Lab webhooks only reach sandbox payments.');
    end if;
    res := public.complete_payment(p_payment_id, 'APPROVED', 'sim_lab_' || p_delivery, '4242');
  exception when others then
    get stacked diagnostics code = pg_exception_hint, msg = message_text;
  end;
  return ticketing_private.lab_trace(started) || pg_catalog.jsonb_build_object(
    'ok', res is not null, 'result', res,
    'code', nullif(code, ''), 'message', msg);
end;
$$;

create function public.lab_scan_traced(p_run uuid, p_ticket_id uuid, p_gate text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare started timestamptz := pg_catalog.clock_timestamp(); res jsonb; code text; msg text;
begin
  begin
    res := public.lab_scan(p_run, p_ticket_id, p_gate);
  exception when others then
    get stacked diagnostics code = pg_exception_hint, msg = message_text;
  end;
  return ticketing_private.lab_trace(started) || pg_catalog.jsonb_build_object(
    'ok', res is not null, 'result', res,
    'code', nullif(code, ''), 'message', msg);
end;
$$;

-- The sandbox as the database stores it right now: every seat that is not
-- free (and which bot holds it), every order, and the door log. Read before
-- lab_finish, while the run still holds the lease.
create function public.lab_snapshot(p_run uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s ticketing_private.lab_state%rowtype;
begin
  select * into s from ticketing_private.lab_state;
  if not found or s.run_id is distinct from p_run then
    perform ticketing_private.fail('INVALID_REQUEST', 'This lab run is not active.');
  end if;
  return pg_catalog.jsonb_build_object(
    'seats', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'seat', st.row_label || st.seat_number, 'status', es.status,
        'holder', case when b.n is not null then 'bot ' || b.n end)
        order by st.row_label, st.x_position)
      from public.event_seats es
      join public.seats st on st.id = es.seat_id
      left join public.reservations r on r.id = es.reservation_id
      left join lateral (select n from pg_catalog.generate_series(1, 100) n
        where ticketing_private.lab_bot(n) = r.user_id) b on true
      where es.event_id = s.event_id and es.status <> 'AVAILABLE'), '[]'::jsonb),
    'orders', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'order', left(o.id::text, 8),
        'tickets', (select count(*) from public.tickets t where t.order_id = o.id))
        order by o.created_at)
      from public.orders o where o.event_id = s.event_id), '[]'::jsonb),
    'scans', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'result', x.result, 'gate', x.gate, 'count', x.n) order by x.result, x.gate)
      from (select result, gate, count(*) n from public.ticket_scans
        where event_id = s.event_id group by result, gate) x), '[]'::jsonb));
end;
$$;

revoke all on function public.lab_reserve_traced(uuid, integer, uuid[]),
  public.lab_webhook_traced(uuid, uuid, integer), public.lab_scan_traced(uuid, uuid, text),
  public.lab_snapshot(uuid) from public, anon, authenticated;
grant execute on function public.lab_reserve_traced(uuid, integer, uuid[]),
  public.lab_webhook_traced(uuid, uuid, integer), public.lab_scan_traced(uuid, uuid, text),
  public.lab_snapshot(uuid) to service_role;

-- Part 2, limits. The lab is public, and each run sends up to 100 requests at
-- this free-tier database. The lease (one run at a time) and the 3-second
-- cool-down stop runs from overlapping, but not one visitor running it all day.
-- So lab_begin_visitor adds two budgets, both counted here, not in the browser:
-- * per visitor: 3 runs per 10 minutes. A visitor is an HMAC of their IP
--   address computed by the server route; the address itself is never stored.
-- * site-wide: 60 runs per hour, whatever the IP. This also bounds the cost
--   of someone rotating addresses: at most about 6,300 calls an hour.
-- A refused run (busy, cooling down, over budget) does not count.
create table ticketing_private.lab_visits (
  id bigint generated always as identity primary key,
  visitor text not null check (visitor ~ '^[0-9a-f]{64}$'),
  at timestamptz not null default now()
);
create index lab_visits_by_visitor on ticketing_private.lab_visits(visitor, at desc);
create index lab_visits_by_time on ticketing_private.lab_visits(at);
revoke all on ticketing_private.lab_visits from public, anon, authenticated;

create function ticketing_private.lab_limit(p_message text, p_retry_seconds integer)
returns void language plpgsql set search_path = '' as $$
begin
  raise exception using message = p_message, hint = 'LAB_LIMIT',
    detail = greatest(1, p_retry_seconds)::text, errcode = 'P0001';
end;
$$;
revoke all on function ticketing_private.lab_limit(text, integer) from public;

create function public.lab_begin_visitor(p_visitor text, p_scenario text, p_bots integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  per_visitor constant integer := 3;
  visitor_window constant interval := interval '10 minutes';
  site_wide constant integer := 60;
  site_window constant interval := interval '1 hour';
  used integer; oldest timestamptz; begun jsonb;
begin
  if p_visitor is null or p_visitor !~ '^[0-9a-f]{64}$' then
    perform ticketing_private.fail('INVALID_REQUEST', 'Unknown visitor.');
  end if;
  -- Serialize budget checks on the lease row, so two runs can't both take
  -- the last slot. lab_begin locks the same row again (same transaction).
  perform 1 from ticketing_private.lab_state for update;
  delete from ticketing_private.lab_visits where at < now() - interval '1 day';

  select count(*), min(at) into used, oldest from ticketing_private.lab_visits
    where at > now() - site_window;
  if used >= site_wide then
    perform ticketing_private.lab_limit(
      'The lab has had a busy hour. It opens again in a few minutes.',
      ceil(extract(epoch from oldest + site_window - now()))::integer);
  end if;
  select count(*), min(at) into used, oldest from ticketing_private.lab_visits
    where visitor = p_visitor and at > now() - visitor_window;
  if used >= per_visitor then
    perform ticketing_private.lab_limit(
      'You''ve used your ' || per_visitor || ' races for now. More unlock shortly.',
      ceil(extract(epoch from oldest + visitor_window - now()))::integer);
  end if;

  begun := public.lab_begin(p_scenario, p_bots);  -- raises LAB_BUSY etc.
  insert into ticketing_private.lab_visits (visitor) values (p_visitor);
  select min(at) into oldest from ticketing_private.lab_visits
    where visitor = p_visitor and at > now() - visitor_window;
  return begun || pg_catalog.jsonb_build_object('quota', pg_catalog.jsonb_build_object(
    'limit', per_visitor,
    'remaining', per_visitor - used - 1,
    'resetsInSeconds', ceil(extract(epoch from oldest + visitor_window - now()))::integer));
end;
$$;
revoke all on function public.lab_begin_visitor(text, text, integer) from public, anon, authenticated;
grant execute on function public.lab_begin_visitor(text, text, integer) to service_role;
