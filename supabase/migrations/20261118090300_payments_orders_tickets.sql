-- Phase 3b: simulated payments, orders and tickets.
--
-- Flow ("hold, pay without the lock, then confirm")
-- 1. Browser: start_payment(reservation, idempotency_key) -> PENDING payment.
--    Same key again returns the same payment (safe retry after a lost reply).
-- 2. Next.js server route plays the payment gateway. It never trusts the
--    browser's amount; the amount is the reservation snapshot total.
-- 3. Gateway "webhook": complete_payment(...) runs with the server-only secret
--    key (service_role). In ONE transaction it marks seats SOLD, creates the
--    order and one ticket per seat, and confirms the reservation. Replaying the
--    webhook returns the same order: duplicates are impossible because of
--    unique(reservation_id) on orders, unique(payment_id) on orders and
--    unique(event_id, seat_id) on tickets, the last line of defense.
-- 4. A payment approved after the hold lapsed is recorded as REFUNDED and no
--    seat is sold: money without a seat, or a seat sold twice, never happens.

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.reservations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  currency text not null default 'PHP' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'PENDING'
    check (status in ('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED')),
  idempotency_key text not null check (length(idempotency_key) between 8 and 100),
  provider_ref text,
  card_last4 text check (card_last4 ~ '^[0-9]{4}$'),
  failure_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);
create unique index payments_one_success on public.payments(reservation_id) where status = 'SUCCEEDED';
create index payments_by_reservation on public.payments(reservation_id);
create trigger payments_updated_at before update on public.payments
for each row execute function ticketing_private.set_updated_at();

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null unique references public.reservations(id) on delete restrict,
  payment_id uuid not null unique references public.payments(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  event_id uuid not null references public.events(id) on delete restrict,
  total_minor bigint not null check (total_minor between 0 and 9007199254740991),
  status text not null default 'CONFIRMED' check (status in ('CONFIRMED')),
  created_at timestamptz not null default now()
);
create index orders_by_user on public.orders(user_id, created_at desc);
create index orders_by_event on public.orders(event_id, created_at);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  event_id uuid not null,
  seat_id uuid not null,
  section_name text not null,
  row_label text not null,
  seat_number text not null,
  price_minor bigint not null check (price_minor between 0 and 9007199254740991),
  status text not null default 'VALID' check (status in ('VALID', 'USED', 'CANCELLED')),
  -- Random per-ticket secret for the future signed-QR check-in step. Never exposed
  -- through a column grant until that step defines how it is presented.
  check_in_secret text not null default replace(gen_random_uuid()::text, '-', ''),
  issued_at timestamptz not null default now(),
  used_at timestamptz,
  -- One ticket per seat per event, ever. The database refuses a duplicate even
  -- if every application-level check were somehow bypassed.
  unique (event_id, seat_id),
  foreign key (event_id, seat_id) references public.event_seats(event_id, seat_id) on delete restrict
);
create index tickets_by_user on public.tickets(user_id, issued_at desc);
create index tickets_by_order on public.tickets(order_id);

alter table public.payments enable row level security;
alter table public.orders enable row level security;
alter table public.tickets enable row level security;
revoke all on public.payments, public.orders, public.tickets from public, anon, authenticated;
grant all on public.payments, public.orders, public.tickets to service_role;
grant select (id, reservation_id, user_id, amount_minor, currency, status, card_last4,
  failure_code, created_at, updated_at) on public.payments to authenticated;
grant select on public.orders to authenticated;
grant select (id, order_id, user_id, event_id, seat_id, section_name, row_label, seat_number,
  price_minor, status, issued_at, used_at) on public.tickets to authenticated;
create policy payments_read_own on public.payments for select to authenticated
using (user_id = (select auth.uid()));
create policy orders_read_own on public.orders for select to authenticated
using (user_id = (select auth.uid()));
create policy tickets_read_own on public.tickets for select to authenticated
using (user_id = (select auth.uid()));

create function ticketing_private.payment_state(p public.payments)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('paymentId', p.id, 'reservationId', p.reservation_id,
    'status', p.status, 'amount', p.amount_minor, 'failureCode', p.failure_code,
    'orderId', (select o.id from public.orders o where o.payment_id = p.id));
$$;
revoke all on function ticketing_private.payment_state(public.payments) from public;

create function public.start_payment(p_reservation_id uuid, p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); p public.payments%rowtype; r public.reservations%rowtype; total bigint;
begin
  if actor is null then
    perform ticketing_private.fail('UNAUTHENTICATED', 'Sign in to check out.', '42501');
  end if;
  if length(coalesce(p_idempotency_key, '')) not between 8 and 100 then
    perform ticketing_private.fail('INVALID_REQUEST', 'A payment request key is required.');
  end if;
  select * into p from public.payments where user_id = actor and idempotency_key = p_idempotency_key;
  if found then
    if p.reservation_id <> p_reservation_id then
      perform ticketing_private.fail('INVALID_REQUEST', 'This payment request key belongs to another reservation.');
    end if;
    return ticketing_private.payment_state(p);
  end if;
  select * into r from public.reservations where id = p_reservation_id and user_id = actor for update;
  if not found then
    perform ticketing_private.fail('NOT_FOUND', 'Reservation not found.');
  end if;
  if r.status = 'CONFIRMED' then
    select * into p from public.payments where reservation_id = r.id and status = 'SUCCEEDED';
    return ticketing_private.payment_state(p);
  end if;
  if r.status = 'ACTIVE' and r.expires_at <= now() then
    perform ticketing_private.release_reservation(r.id, 'EXPIRED');
    r.status := 'EXPIRED';
  end if;
  if r.status <> 'ACTIVE' then
    perform ticketing_private.fail(case when r.status = 'EXPIRED' then 'RESERVATION_EXPIRED' else 'INVALID_REQUEST' end,
      case when r.status = 'EXPIRED' then 'Your hold has expired. Please choose seats again.'
        else 'This reservation is no longer active.' end);
  end if;
  select coalesce(sum(price_minor), 0) into total from public.reservation_items where reservation_id = r.id;
  insert into public.payments (reservation_id, user_id, amount_minor, idempotency_key)
  values (r.id, actor, total, p_idempotency_key) returning * into p;
  return ticketing_private.payment_state(p);
end;
$$;
revoke all on function public.start_payment(uuid, text) from public, anon;
grant execute on function public.start_payment(uuid, text) to authenticated;

-- The gateway webhook. service_role only: browsers cannot mark themselves paid.
create function public.complete_payment(p_payment_id uuid, p_outcome text,
  p_provider_ref text default null, p_card_last4 text default null, p_failure_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.payments%rowtype; r public.reservations%rowtype; sold integer; items integer;
  new_order uuid; reason text;
begin
  select * into p from public.payments where id = p_payment_id for update;
  if not found then
    perform ticketing_private.fail('NOT_FOUND', 'Payment not found.');
  end if;
  -- Replayed webhook: report the outcome already recorded, change nothing.
  if p.status <> 'PENDING' then return ticketing_private.payment_state(p); end if;
  if p_outcome not in ('APPROVED', 'DECLINED') then
    perform ticketing_private.fail('INVALID_REQUEST', 'Unknown payment outcome.');
  end if;
  update public.payments set provider_ref = p_provider_ref, card_last4 = p_card_last4
    where id = p.id;
  if p_outcome = 'DECLINED' then
    update public.payments set status = 'FAILED', failure_code = coalesce(p_failure_code, 'card_declined')
      where id = p.id returning * into p;
    return ticketing_private.payment_state(p);
  end if;

  select * into r from public.reservations where id = p.reservation_id for update;
  begin
    if r.status <> 'ACTIVE' or r.expires_at <= now() then
      perform ticketing_private.fail('HOLD_EXPIRED', 'The hold expired before payment completed.');
    end if;
    select count(*) into items from public.reservation_items where reservation_id = r.id;
    update public.event_seats set status = 'SOLD', held_until = null
      where reservation_id = r.id and status = 'HELD';
    get diagnostics sold = row_count;
    if sold <> items or items = 0 then
      perform ticketing_private.fail('SEATS_LOST', 'The held seats are no longer held by this reservation.');
    end if;
    insert into public.orders (reservation_id, payment_id, user_id, event_id, total_minor)
    values (r.id, p.id, r.user_id, r.event_id, p.amount_minor) returning id into new_order;
    insert into public.tickets (order_id, user_id, event_id, seat_id, section_name, row_label,
      seat_number, price_minor)
    select new_order, r.user_id, i.event_id, i.seat_id, i.section_name, i.row_label, i.seat_number, i.price_minor
    from public.reservation_items i where i.reservation_id = r.id;
    update public.reservations set status = 'CONFIRMED' where id = r.id;
    update public.payments set status = 'SUCCEEDED' where id = p.id returning * into p;
    update public.waiting_room_entries set status = 'COMPLETED'
      where event_id = r.event_id and user_id = r.user_id and status = 'ADMITTED';
  exception when sqlstate 'P0001' or unique_violation then
    -- Everything inside this block is rolled back; record the refund instead.
    get stacked diagnostics reason = pg_exception_hint;
    if r.status = 'ACTIVE' and r.expires_at <= now() then
      perform ticketing_private.release_reservation(r.id, 'EXPIRED');
    end if;
    update public.payments set status = 'REFUNDED', failure_code = coalesce(nullif(reason, ''), 'duplicate_seat')
      where id = p.id returning * into p;
  end;
  return ticketing_private.payment_state(p);
end;
$$;
revoke all on function public.complete_payment(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.complete_payment(uuid, text, text, text, text) to service_role;
