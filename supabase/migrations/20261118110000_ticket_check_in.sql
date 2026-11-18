-- Step 5: QR tickets and door check-in.
--
-- The pass
-- * Each ticket already carries a random 128-bit check_in_secret (never granted
--   to clients as a column). Its owner fetches the pass through
--   get_ticket_pass(), which returns "TKT1.<ticket id>.<secret>"; that string is
--   what the QR code encodes. Guessing a valid pass means guessing 128 random
--   bits, and the ticket id alone is useless.
--
-- The door ("no duplicate entries")
-- * Redeeming is ONE conditional UPDATE: status VALID -> USED, only when the
--   secret matches and the ticket belongs to the event being scanned. Two
--   gates scanning the same pass at the same instant: the first row-locks and
--   commits; the second re-checks, finds USED, matches zero rows and is told
--   "already checked in at Gate A, 19:42". Same pattern as seat holds.
-- * Every scan, accepted or refused, is logged for the organizer.

alter table public.tickets
  add column checked_in_gate text check (length(checked_in_gate) between 1 and 40),
  add column checked_in_by uuid references auth.users(id) on delete set null,
  add constraint tickets_check_in_state check (
    (status = 'USED') = (used_at is not null and checked_in_gate is not null)
    or status = 'CANCELLED');
grant select (checked_in_gate) on public.tickets to authenticated;

create table public.ticket_scans (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  -- Null when the scanned code did not match any ticket.
  ticket_id uuid references public.tickets(id) on delete cascade,
  gate text not null check (length(gate) between 1 and 40),
  result text not null
    check (result in ('ADMITTED', 'ALREADY_USED', 'INVALID', 'WRONG_EVENT', 'CANCELLED')),
  scanned_by uuid references auth.users(id) on delete set null,
  scanned_at timestamptz not null default clock_timestamp()
);
create index ticket_scans_by_event on public.ticket_scans(event_id, scanned_at desc);
create index ticket_scans_by_ticket on public.ticket_scans(ticket_id) where ticket_id is not null;
alter table public.ticket_scans enable row level security;
revoke all on public.ticket_scans from public, anon, authenticated;
grant all on public.ticket_scans to service_role;
grant select on public.ticket_scans to authenticated;
-- Door staff (any member of the event's organizer) read their event's scan log.
create policy ticket_scans_read_staff on public.ticket_scans for select to authenticated
using (ticketing_private.is_member((select e.organizer_id from public.events e where e.id = event_id)));

-- Shared by the staff RPC and the Concurrency Lab. The caller has already
-- decided who may scan; this only redeems and logs.
create function ticketing_private.redeem_ticket(p_event_id uuid, p_code text, p_gate text, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  parts text[] := regexp_match(coalesce(p_code, ''),
    '^TKT1\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{32})$');
  gate text := left(trim(coalesce(p_gate, '')), 40);
  t public.tickets%rowtype;
  outcome text;
begin
  if gate = '' then
    perform ticketing_private.fail('INVALID_REQUEST', 'Name the gate you are scanning at.');
  end if;
  if parts is not null then
    update public.tickets
      set status = 'USED', used_at = clock_timestamp(), checked_in_gate = gate, checked_in_by = p_actor
    where id = parts[1]::uuid and check_in_secret = parts[2]
      and event_id = p_event_id and status = 'VALID'
    returning * into t;
    if found then
      outcome := 'ADMITTED';
    else
      select * into t from public.tickets where id = parts[1]::uuid;
      outcome := case
        -- Same answer for "no such ticket" and "wrong secret": reveal nothing.
        when not found or t.check_in_secret <> parts[2] then 'INVALID'
        when t.event_id <> p_event_id then 'WRONG_EVENT'
        when t.status = 'USED' then 'ALREADY_USED'
        else 'CANCELLED' end;
    end if;
  else
    outcome := 'INVALID';
  end if;
  insert into public.ticket_scans (event_id, ticket_id, gate, result, scanned_by)
  values (p_event_id, case when outcome = 'INVALID' then null else t.id end, gate, outcome, p_actor);
  return jsonb_build_object(
    'result', outcome,
    'gate', gate,
    'scannedAt', clock_timestamp(),
    'ticketId', case when outcome = 'INVALID' then null else t.id end,
    'seat', case when outcome in ('ADMITTED', 'ALREADY_USED') then jsonb_build_object(
      'section', t.section_name, 'row', t.row_label, 'number', t.seat_number) end,
    'usedAt', case when outcome in ('ADMITTED', 'ALREADY_USED') then t.used_at end,
    'usedGate', case when outcome in ('ADMITTED', 'ALREADY_USED') then t.checked_in_gate end);
end;
$$;
revoke all on function ticketing_private.redeem_ticket(uuid, text, text, uuid) from public;

-- Door staff scan a pass for one of their organizer's events.
create function public.check_in_ticket(p_event_id uuid, p_code text, p_gate text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then
    perform ticketing_private.fail('UNAUTHENTICATED', 'Sign in to scan tickets.', '42501');
  end if;
  if not exists (select 1 from public.events e
      where e.id = p_event_id and ticketing_private.is_member(e.organizer_id)) then
    perform ticketing_private.fail('NOT_FOUND', 'You can only scan tickets for your own events.');
  end if;
  return ticketing_private.redeem_ticket(p_event_id, p_code, p_gate, actor);
end;
$$;
revoke all on function public.check_in_ticket(uuid, text, text) from public, anon;
grant execute on function public.check_in_ticket(uuid, text, text) to authenticated;

-- The owner's pass. Only the ticket holder ever sees the secret.
create function public.get_ticket_pass(p_ticket_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.tickets%rowtype;
begin
  select * into t from public.tickets where id = p_ticket_id and user_id = auth.uid();
  if not found then
    -- Raised inline (not via fail()) so this read-only function stays STABLE.
    raise exception using message = 'Ticket not found.', hint = 'NOT_FOUND', errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'code', 'TKT1.' || t.id::text || '.' || t.check_in_secret,
    'status', t.status,
    'usedAt', t.used_at,
    'gate', t.checked_in_gate);
end;
$$;
revoke all on function public.get_ticket_pass(uuid) from public, anon;
grant execute on function public.get_ticket_pass(uuid) to authenticated;

-- Door dashboard: progress plus the latest scans (aggregated; staff never read
-- fans' tickets row by row).
create function public.event_check_in_summary(p_event_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.events e
      where e.id = p_event_id and ticketing_private.is_member(e.organizer_id)) then
    raise exception using message = 'You can only view check-in for your own events.',
      hint = 'NOT_FOUND', errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'issued', (select count(*) from public.tickets where event_id = p_event_id and status <> 'CANCELLED'),
    'checkedIn', (select count(*) from public.tickets where event_id = p_event_id and status = 'USED'),
    'refused', (select count(*) from public.ticket_scans where event_id = p_event_id and result <> 'ADMITTED'),
    'recent', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'gate', s.gate, 'result', s.result, 'scannedAt', s.scanned_at,
        'seat', case when t.id is null then null else
          t.section_name || ' · Row ' || t.row_label || ' · Seat ' || t.seat_number end)
        order by s.scanned_at desc)
      from (select * from public.ticket_scans where event_id = p_event_id
        order by scanned_at desc limit 15) s
      left join public.tickets t on t.id = s.ticket_id), '[]'::jsonb));
end;
$$;
revoke all on function public.event_check_in_summary(uuid) from public, anon;
grant execute on function public.event_check_in_summary(uuid) to authenticated;
