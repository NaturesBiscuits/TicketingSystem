-- Virtual waiting room ("the lobby") for high-demand events.
-- Model: capacity-based admission. At most `waiting_room_capacity` fans may be
-- shopping (ADMITTED and not expired) at once. Everyone else waits in FIFO
-- order. A fan's admission lasts `waiting_room_window_minutes`; buying tickets
-- or leaving frees the slot early. reserve_seats() enforces admission on the
-- server, so skipping the lobby page in the browser does not skip the queue.

create table public.waiting_room_entries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'WAITING'
    check (status in ('WAITING', 'ADMITTED', 'COMPLETED', 'EXPIRED', 'LEFT')),
  joined_at timestamptz not null default clock_timestamp(),
  admitted_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (event_id, user_id),
  check ((status = 'ADMITTED') = (expires_at is not null and admitted_at is not null)
    or status in ('COMPLETED', 'EXPIRED'))
);
-- FIFO scan of the waiting line and a count of active shoppers per event.
create index waiting_room_line on public.waiting_room_entries(event_id, joined_at, id)
  where status = 'WAITING';
create index waiting_room_admitted on public.waiting_room_entries(event_id, expires_at)
  where status = 'ADMITTED';
create index waiting_room_by_user on public.waiting_room_entries(user_id);
create trigger waiting_room_updated_at before update on public.waiting_room_entries
for each row execute function ticketing_private.set_updated_at();

alter table public.waiting_room_entries enable row level security;
revoke all on public.waiting_room_entries from public, anon, authenticated;
grant all on public.waiting_room_entries to service_role;
grant select on public.waiting_room_entries to authenticated;
-- Fans read only their own entry; all writes go through the RPCs below.
create policy waiting_room_read_own on public.waiting_room_entries for select to authenticated
using (user_id = (select auth.uid()));

-- Expire stale admissions and admit the next fans in line for one event.
-- The per-event advisory lock serializes admission so two concurrent callers
-- cannot both fill the same free slot (no over-admission).
create function ticketing_private.admit_waiting(p_event_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare cap integer; window_minutes integer; active integer;
begin
  select waiting_room_capacity, waiting_room_window_minutes into cap, window_minutes
    from public.events where id = p_event_id and waiting_room_enabled;
  if cap is null then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('waiting-room:' || p_event_id::text, 0));
  update public.waiting_room_entries set status = 'EXPIRED'
    where event_id = p_event_id and status = 'ADMITTED' and expires_at <= now();
  select count(*) into active from public.waiting_room_entries
    where event_id = p_event_id and status = 'ADMITTED';
  if active >= cap then return; end if;
  update public.waiting_room_entries w
    set status = 'ADMITTED', admitted_at = now(),
        expires_at = now() + make_interval(mins => window_minutes)
  where w.id in (
    select id from public.waiting_room_entries
    where event_id = p_event_id and status = 'WAITING'
    order by joined_at, id limit cap - active
  );
end;
$$;
revoke all on function ticketing_private.admit_waiting(uuid) from public;

create function ticketing_private.waiting_room_snapshot(p_event_id uuid, p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'enabled', e.waiting_room_enabled,
    'status', coalesce(w.status, 'NOT_JOINED'),
    'position', case when w.status = 'WAITING' then (
      select count(*) + 1 from public.waiting_room_entries x
      where x.event_id = e.id and x.status = 'WAITING'
        and (x.joined_at, x.id) < (w.joined_at, w.id)) end,
    'waiting', (select count(*) from public.waiting_room_entries x
      where x.event_id = e.id and x.status = 'WAITING'),
    'shopping', (select count(*) from public.waiting_room_entries x
      where x.event_id = e.id and x.status = 'ADMITTED' and x.expires_at > now()),
    'capacity', e.waiting_room_capacity,
    'windowMinutes', e.waiting_room_window_minutes,
    'admittedUntil', case when w.status = 'ADMITTED' then w.expires_at end,
    'joinedAt', w.joined_at,
    'serverTime', now())
  from public.events e
  left join public.waiting_room_entries w on w.event_id = e.id and w.user_id = p_user
  where e.id = p_event_id;
$$;
revoke all on function ticketing_private.waiting_room_snapshot(uuid, uuid) from public;

-- Join (or re-join at the back after expiring/leaving/buying). Idempotent while
-- WAITING or ADMITTED: refreshing the lobby never costs a fan their place.
create function public.join_waiting_room(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then
    perform ticketing_private.fail('UNAUTHENTICATED', 'Sign in to join the queue.', '42501');
  end if;
  if not exists (select 1 from public.events where id = p_event_id and status = 'PUBLISHED'
      and starts_at > now() and waiting_room_enabled) then
    perform ticketing_private.fail('INVALID_REQUEST', 'This event does not have an open queue.');
  end if;
  insert into public.waiting_room_entries (event_id, user_id) values (p_event_id, actor)
  on conflict (event_id, user_id) do update
    set status = 'WAITING', joined_at = clock_timestamp(), admitted_at = null, expires_at = null
    where public.waiting_room_entries.status in ('COMPLETED', 'EXPIRED', 'LEFT')
       or (public.waiting_room_entries.status = 'ADMITTED' and public.waiting_room_entries.expires_at <= now());
  perform ticketing_private.admit_waiting(p_event_id);
  return ticketing_private.waiting_room_snapshot(p_event_id, actor);
end;
$$;

-- Polled by the lobby. It also drives admission, so the line keeps moving even
-- between scheduled cleanup runs.
create function public.waiting_room_status(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if not ticketing_private.can_read_event(p_event_id) then
    perform ticketing_private.fail('NOT_FOUND', 'This event could not be found.');
  end if;
  perform ticketing_private.admit_waiting(p_event_id);
  return ticketing_private.waiting_room_snapshot(p_event_id, actor);
end;
$$;

create function public.leave_waiting_room(p_event_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.waiting_room_entries set status = 'LEFT', admitted_at = null, expires_at = null
  where event_id = p_event_id and user_id = auth.uid() and status in ('WAITING', 'ADMITTED');
  perform ticketing_private.admit_waiting(p_event_id);
end;
$$;

revoke all on function public.join_waiting_room(uuid), public.waiting_room_status(uuid),
  public.leave_waiting_room(uuid) from public, anon;
grant execute on function public.join_waiting_room(uuid), public.leave_waiting_room(uuid)
  to authenticated;
-- Anonymous visitors may see the line length before signing in.
grant execute on function public.waiting_room_status(uuid) to anon, authenticated;

-- Used by reserve_seats(): is this fan currently allowed to shop?
create function ticketing_private.has_admission(p_event_id uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not e.waiting_room_enabled or exists (
    select 1 from public.waiting_room_entries w
    where w.event_id = e.id and w.user_id = p_user
      and w.status = 'ADMITTED' and w.expires_at > now())
  from public.events e where e.id = p_event_id;
$$;
revoke all on function ticketing_private.has_admission(uuid, uuid) from public;
