-- Phase 3a: seat holds (reservations).
--
-- Concurrency model
-- * The seat row in event_seats is the single source of truth. A seat is held
--   by setting status = 'HELD' + reservation_id + held_until in ONE conditional
--   UPDATE that only matches seats that are free right now. Two fans racing for
--   the same seat: the first transaction row-locks it; the second waits only
--   until that commit (milliseconds, never while anyone browses), re-checks the
--   condition, matches zero rows and fails with SEAT_UNAVAILABLE.
-- * Multi-seat holds are all-or-nothing: if fewer rows matched than requested,
--   the function raises and the whole transaction (reservation row included)
--   rolls back. No ghost holds, no partial holds.
-- * Locks are taken in seat_id order so two overlapping multi-seat requests can
--   never deadlock.
-- * Expiry never depends on a background job for correctness: a HELD seat whose
--   held_until has passed is treated as free by every read and by the next
--   reserve. pg_cron cleanup (later migration) only tidies rows and notifies.

create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  event_id uuid not null references public.events(id) on delete restrict,
  status text not null default 'ACTIVE'
    check (status in ('ACTIVE', 'EXPIRED', 'CANCELLED', 'CONFIRMED')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_at > created_at)
);
-- One live hold per fan per event; starting a new one releases the old one.
create unique index reservations_one_active on public.reservations(user_id, event_id)
  where status = 'ACTIVE';
create index reservations_by_user on public.reservations(user_id, created_at desc);
create index reservations_active_expiry on public.reservations(expires_at) where status = 'ACTIVE';
create index reservations_by_event on public.reservations(event_id, status);
create trigger reservations_updated_at before update on public.reservations
for each row execute function ticketing_private.set_updated_at();

-- Seat and price snapshot taken at hold time: later display changes never
-- change what the fan agreed to pay.
create table public.reservation_items (
  reservation_id uuid not null references public.reservations(id) on delete cascade,
  event_id uuid not null,
  seat_id uuid not null,
  section_name text not null,
  row_label text not null,
  seat_number text not null,
  price_minor bigint not null check (price_minor between 0 and 9007199254740991),
  primary key (reservation_id, seat_id),
  foreign key (event_id, seat_id) references public.event_seats(event_id, seat_id) on delete restrict
);
create index reservation_items_seat on public.reservation_items(event_id, seat_id);

-- Booking state on the inventory row. The CHECK makes impossible states
-- unrepresentable: a held seat always has an owner and a deadline; a free seat
-- has neither; a blocked seat can never be booked.
alter table public.event_seats drop constraint event_seats_phase1_no_bookings;
alter table public.event_seats
  add column reservation_id uuid references public.reservations(id) on delete restrict,
  add column held_until timestamptz,
  add constraint event_seats_booking_state check (
    (status = 'AVAILABLE' and reservation_id is null and held_until is null)
    or (status = 'HELD' and reservation_id is not null and held_until is not null)
    or (status = 'SOLD' and reservation_id is not null and held_until is null)),
  add constraint event_seats_blocked_unbooked check (not is_blocked or status = 'AVAILABLE');
create index event_seats_reservation on public.event_seats(reservation_id) where reservation_id is not null;
create index event_seats_held_expiry on public.event_seats(held_until) where status = 'HELD';

-- Phase 1's configuration guard locked the venue row on EVERY inventory update.
-- Booking updates would then queue behind each other venue-wide. Fire it only
-- for configuration columns; booking columns are written solely by the
-- SECURITY DEFINER functions below (clients have no UPDATE grant on them).
drop trigger inventory_guard on public.event_seats;
create trigger inventory_guard
before insert or delete or update of event_id, seat_id, venue_id, price_tier_id, is_blocked
on public.event_seats
for each row execute function ticketing_private.guard_event_configuration();

alter table public.reservations enable row level security;
alter table public.reservation_items enable row level security;
revoke all on public.reservations, public.reservation_items from public, anon, authenticated;
grant all on public.reservations, public.reservation_items to service_role;
grant select on public.reservations, public.reservation_items to authenticated;
create policy reservations_read_own on public.reservations for select to authenticated
using (user_id = (select auth.uid()));
create policy reservation_items_read_own on public.reservation_items for select to authenticated
using (exists (select 1 from public.reservations r
  where r.id = reservation_id and r.user_id = (select auth.uid())));

-- Public availability now reflects expiry in real time. Still no owners/IDs.
create or replace view public.seat_availability with (security_invoker = true) as
select event_id, seat_id, price_tier_id,
  case when status = 'HELD' and held_until <= now() then 'AVAILABLE' else status end as status,
  is_blocked
from public.event_seats;
grant select (held_until) on public.event_seats to anon, authenticated;

-- Seat map for one event in a single round trip.
create function public.get_event_seat_map(p_event_id uuid)
returns table (seat_id uuid, section_id uuid, section_name text, section_order integer,
  row_label text, seat_number text, price_minor bigint, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not ticketing_private.can_read_event(p_event_id) then
    -- Raised inline (not via fail()) so this read-only function stays STABLE.
    raise exception using message = 'This event could not be found.', hint = 'NOT_FOUND', errcode = 'P0001';
  end if;
  return query
  select s.id, sec.id, sec.name, sec.sort_order, s.row_label, s.seat_number, t.price_minor,
    case when es.is_blocked then 'BLOCKED'
      when es.status = 'HELD' and es.held_until <= now() then 'AVAILABLE'
      else es.status end
  from public.event_seats es
  join public.seats s on s.id = es.seat_id
  join public.venue_sections sec on sec.id = s.section_id
  join public.price_tiers t on t.id = es.price_tier_id
  where es.event_id = p_event_id
  order by sec.sort_order, s.row_label, s.y_position, s.x_position;
end;
$$;
revoke all on function public.get_event_seat_map(uuid) from public;
grant execute on function public.get_event_seat_map(uuid) to anon, authenticated;

-- Release one reservation's held seats (cancel / replace / expire).
create function ticketing_private.release_reservation(p_reservation_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.event_seats set status = 'AVAILABLE', reservation_id = null, held_until = null
  where reservation_id = p_reservation_id and status = 'HELD';
  update public.reservations set status = p_status
  where id = p_reservation_id and status = 'ACTIVE';
end;
$$;
revoke all on function ticketing_private.release_reservation(uuid, text) from public;

create function public.reserve_seats(p_event_id uuid, p_seat_ids uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  seat_ids uuid[];
  requested integer;
  held integer;
  hold_until timestamptz := now() + interval '10 minutes';
  new_id uuid;
  previous uuid;
begin
  if actor is null then
    perform ticketing_private.fail('UNAUTHENTICATED', 'Sign in to reserve seats.', '42501');
  end if;
  select array_agg(distinct id order by id) into seat_ids
    from unnest(p_seat_ids) id where id is not null;
  requested := coalesce(array_length(seat_ids, 1), 0);
  if requested not between 1 and 8 or requested <> coalesce(array_length(p_seat_ids, 1), 0) then
    perform ticketing_private.fail('INVALID_REQUEST', 'Choose between 1 and 8 different seats.');
  end if;
  if not exists (select 1 from public.events
      where id = p_event_id and status = 'PUBLISHED' and starts_at > now()) then
    perform ticketing_private.fail('INVALID_REQUEST', 'This event is not open for booking.');
  end if;
  if not ticketing_private.has_admission(p_event_id, actor) then
    perform ticketing_private.fail('QUEUE_REQUIRED', 'This event is busy. Join the queue to shop for seats.');
  end if;
  -- Never wait long behind another transaction; report "busy" instead.
  set local lock_timeout = '3s';

  -- Starting a new hold for this event releases the fan's previous one.
  select id into previous from public.reservations
    where user_id = actor and event_id = p_event_id and status = 'ACTIVE' for update;
  if previous is not null then
    perform ticketing_private.release_reservation(previous, 'CANCELLED');
  end if;

  insert into public.reservations (user_id, event_id, expires_at)
  values (actor, p_event_id, hold_until) returning id into new_id;

  -- Deterministic lock order (seat_id) prevents deadlocks between overlapping
  -- requests. Only free seats are locked and claimed.
  perform 1 from public.event_seats
    where event_id = p_event_id and seat_id = any(seat_ids)
    order by seat_id for update;
  -- Holds that lapsed but were not cleaned up yet: mark their reservations.
  update public.reservations r set status = 'EXPIRED'
  where r.status = 'ACTIVE' and r.expires_at <= now() and r.id in (
    select reservation_id from public.event_seats
    where event_id = p_event_id and seat_id = any(seat_ids)
      and status = 'HELD' and held_until <= now());
  update public.event_seats
    set status = 'HELD', reservation_id = new_id, held_until = hold_until
  where event_id = p_event_id and seat_id = any(seat_ids) and not is_blocked
    and (status = 'AVAILABLE' or (status = 'HELD' and held_until <= now()));
  get diagnostics held = row_count;
  if held <> requested then
    -- Raising rolls back the reservation insert and every seat claimed above.
    perform ticketing_private.fail('SEAT_UNAVAILABLE',
      'One or more seats were just taken. Refresh availability and choose again.');
  end if;

  insert into public.reservation_items (reservation_id, event_id, seat_id, section_name,
    row_label, seat_number, price_minor)
  select new_id, es.event_id, es.seat_id, sec.name, s.row_label, s.seat_number, t.price_minor
  from public.event_seats es
  join public.seats s on s.id = es.seat_id
  join public.venue_sections sec on sec.id = s.section_id
  join public.price_tiers t on t.id = es.price_tier_id
  where es.reservation_id = new_id;
  return new_id;
exception
  -- Releasing a previous hold takes locks before the ordered claim, so a rare
  -- deadlock is possible; PostgreSQL aborts one side and we report "busy".
  when lock_not_available or deadlock_detected then
    perform ticketing_private.fail('SEAT_UNAVAILABLE',
      'Those seats are being booked right now. Try again in a moment.');
    return null; -- unreachable: fail() always raises
end;
$$;

create function public.cancel_reservation(p_reservation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.reservations%rowtype;
begin
  select * into r from public.reservations
    where id = p_reservation_id and user_id = auth.uid() for update;
  if not found then
    perform ticketing_private.fail('NOT_FOUND', 'Reservation not found.');
  end if;
  if r.status = 'CONFIRMED' then
    perform ticketing_private.fail('INVALID_REQUEST', 'This reservation is already confirmed.');
  end if;
  perform ticketing_private.release_reservation(r.id, 'CANCELLED');
end;
$$;

revoke all on function public.reserve_seats(uuid, uuid[]), public.cancel_reservation(uuid)
  from public, anon;
grant execute on function public.reserve_seats(uuid, uuid[]), public.cancel_reservation(uuid)
  to authenticated;
