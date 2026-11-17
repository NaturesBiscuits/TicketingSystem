-- Phase 4: live seat map notifications, scheduled cleanup, organizer analytics.

-- Live seat map. After any statement that changes booking state, broadcast one
-- message per event on the public topic "event:<id>:seats" with only
-- {seatId, status}: no owners, reservation IDs or prices. Clients apply the
-- patch for instant feedback and then refetch the authoritative snapshot (and
-- always refetch after a reconnect), so a missed message can never leave a
-- browser permanently wrong. Statement-level + transition tables = one message
-- per reserve/confirm/cleanup statement instead of one per seat.
create function ticketing_private.broadcast_seat_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare ev record;
begin
  if pg_catalog.to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return null;
  end if;
  for ev in
    select n.event_id, count(*) as changed,
      jsonb_agg(jsonb_build_object('seatId', n.seat_id,
        'status', case when n.is_blocked then 'BLOCKED' else n.status end)) as seats
    from new_rows n join old_rows o on o.event_id = n.event_id and o.seat_id = n.seat_id
    where n.status is distinct from o.status or n.reservation_id is distinct from o.reservation_id
      or n.is_blocked is distinct from o.is_blocked
    group by n.event_id
  loop
    begin
      perform realtime.send(
        case when ev.changed > 200 then jsonb_build_object('refresh', true)
          else jsonb_build_object('seats', ev.seats) end,
        'seats_changed', 'event:' || ev.event_id::text || ':seats', false);
    exception when others then
      -- Notifications are best-effort. A broadcast failure must never roll back
      -- a booking; clients also poll and resync.
      null;
    end;
  end loop;
  return null;
end;
$$;
revoke all on function ticketing_private.broadcast_seat_changes() from public;
create trigger event_seats_broadcast after update on public.event_seats
referencing old table as old_rows new table as new_rows
for each statement execute function ticketing_private.broadcast_seat_changes();

-- Tidy lapsed holds and queue admissions. Correctness never depends on this
-- (every read and reserve already treats expired holds as free); it returns
-- rows to a clean state and triggers the broadcast above so maps update.
create function ticketing_private.release_expired_holds()
returns integer language plpgsql security definer set search_path = '' as $$
declare released integer; ev uuid;
begin
  with expired as (
    update public.reservations set status = 'EXPIRED'
    where status = 'ACTIVE' and expires_at <= now() returning id
  )
  update public.event_seats set status = 'AVAILABLE', reservation_id = null, held_until = null
  where status = 'HELD' and reservation_id in (select id from expired);
  get diagnostics released = row_count;
  for ev in select distinct event_id from public.waiting_room_entries
    where status = 'WAITING' or (status = 'ADMITTED' and expires_at <= now())
  loop
    perform ticketing_private.admit_waiting(ev);
  end loop;
  return released;
end;
$$;
revoke all on function ticketing_private.release_expired_holds() from public;
grant execute on function ticketing_private.release_expired_holds() to service_role;

-- Schedule cleanup every minute when pg_cron is available (it is on Supabase,
-- locally and hosted). Skipped quietly elsewhere.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('ticketing-release-expired-holds', '* * * * *',
      'select ticketing_private.release_expired_holds()');
  end if;
end;
$$;

-- Organizer dashboard numbers, aggregated in the database. Organizers cannot
-- read other fans' orders row by row (RLS); they get totals for their own
-- organizations only.
create function public.organizer_analytics()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid(); result jsonb;
begin
  if actor is null then
    -- Raised inline (not via fail()) so this read-only function stays STABLE.
    raise exception using message = 'Sign in to view analytics.', hint = 'UNAUTHENTICATED', errcode = '42501';
  end if;
  with evs as (
    select e.id, e.status from public.events e
    where e.organizer_id in (select organizer_id from public.organizer_members where user_id = actor)
  ), days as (
    select (now() at time zone 'Asia/Manila')::date - g as day from generate_series(0, 6) g
  )
  select jsonb_build_object(
    'revenue', coalesce((select sum(o.total_minor) from public.orders o where o.event_id in (select id from evs)), 0),
    'ticketsSold', (select count(*) from public.tickets t where t.event_id in (select id from evs) and t.status <> 'CANCELLED'),
    'activeReservations', (select count(*) from public.reservations r
      where r.event_id in (select id from evs) and r.status = 'ACTIVE' and r.expires_at > now()),
    'publishedEvents', (select count(*) from evs where status = 'PUBLISHED'),
    'sales', (select jsonb_agg(jsonb_build_object('day', d.day, 'amount', coalesce((
        select sum(o.total_minor) from public.orders o
        where o.event_id in (select id from evs)
          and (o.created_at at time zone 'Asia/Manila')::date = d.day), 0)) order by d.day)
      from days d),
    'reservationCounts', (select jsonb_agg(jsonb_build_object('label', lower(s.status), 'count', (
        select count(*) from public.reservations r where r.event_id in (select id from evs)
          and case when r.status = 'ACTIVE' and r.expires_at <= now() then 'EXPIRED' else r.status end = s.status))
        order by s.ord)
      from (values ('ACTIVE', 1), ('CONFIRMED', 2), ('CANCELLED', 3), ('EXPIRED', 4)) s(status, ord))
  ) into result;
  return result;
end;
$$;
revoke all on function public.organizer_analytics() from public, anon;
grant execute on function public.organizer_analytics() to authenticated;
