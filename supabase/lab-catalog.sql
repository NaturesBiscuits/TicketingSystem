-- Concurrency Lab sandbox (hosted-safe, also loaded by the local seed).
-- Creates a fictional "Concurrency Lab" organizer, one sandbox venue (50 seats),
-- one sandbox event hidden from the public catalogue, and 100 credential-less
-- lab bots (no email, no password: they cannot sign in; only the lab functions
-- act as them). No real fans, tickets, orders or keys. Idempotent.
--
--   pnpm dlx supabase@3.1.0 db query --remote --file supabase/lab-catalog.sql
--
-- A single DO statement is one transaction: it all lands or none of it does.
do $$
declare
  v_owner constant uuid := '1ab00000-0000-4000-8000-000000000001';
  v_org constant uuid := '1ab00000-0000-4000-8000-000000000010';
  v_venue constant uuid := '1ab00000-0000-4000-8000-000000000020';
  v_section constant uuid := '1ab00000-0000-4000-8000-000000000030';
  v_event constant uuid := '1ab00000-0000-4000-8000-000000000040';
  v_tier constant uuid := '1ab00000-0000-4000-8000-000000000050';
begin
  if exists (select 1 from ticketing_private.lab_state) then
    raise notice 'Concurrency Lab already present; nothing to do.';
    return;
  end if;
  insert into auth.users (id, aud, role, raw_user_meta_data, created_at, updated_at)
  values (v_owner, 'authenticated', 'authenticated', '{"name":"Concurrency Lab"}', now(), now())
  on conflict (id) do nothing;
  insert into auth.users (id, aud, role, raw_user_meta_data, created_at, updated_at)
  select ticketing_private.lab_bot(n), 'authenticated', 'authenticated',
    jsonb_build_object('name', 'Lab bot ' || lpad(n::text, 3, '0')), now(), now()
  from generate_series(1, 100) n
  on conflict (id) do nothing;

  insert into public.organizers (id, name, slug, description, owner_user_id)
  values (v_org, 'Concurrency Lab', 'concurrency-lab',
    'Sandbox organizer for the public Concurrency Lab. Bots only; resets on every run.', v_owner);
  insert into public.organizer_members (organizer_id, user_id, role) values (v_org, v_owner, 'OWNER');

  insert into public.venues (id, organizer_id, name, slug, description, address, city, capacity, is_sandbox)
  values (v_venue, v_org, 'Lab Hall', 'lab-hall',
    'A sandbox room where bots race for seats so you can watch the guarantees hold.',
    'Sandbox', 'Sandbox', 50, true);
  insert into public.venue_sections (id, venue_id, name, section_code, sort_order, layout_data)
  values (v_section, v_venue, 'Lab floor', 'LAB', 0,
    '{"rows":["A","B","C","D","E"],"seatsPerRow":10,"defaultPrice":100000}');
  insert into public.seats (id, section_id, venue_id, row_label, seat_number, x_position, y_position)
  select md5('lab-seat-' || r.label || '-' || n)::uuid, v_section, v_venue, r.label, n::text, n * 28, r.i * 28
  from unnest(array['A','B','C','D','E']) with ordinality r(label, i)
  cross join generate_series(1, 10) n;

  insert into public.events (id, organizer_id, venue_id, title, slug, subtitle, description, category,
    poster, featured, starts_at, ends_at, is_sandbox)
  values (v_event, v_org, v_venue, 'CONCURRENCY LAB', 'concurrency-lab', 'Bots only · Resets every run',
    'The sandbox event behind the Concurrency Lab. Lab bots race for these seats through the real booking engine. Anything held, bought or scanned here is wiped at the start of every lab run.',
    'Arts', 'ink', false, now() + interval '5 years', now() + interval '5 years 3 hours', true);
  insert into public.price_tiers (id, event_id, venue_id, section_id, name, price_minor)
  values (v_tier, v_event, v_venue, v_section, 'Lab floor', 100000);
  insert into public.event_seats (event_id, seat_id, venue_id, price_tier_id)
  select v_event, s.id, v_venue, v_tier from public.seats s where s.venue_id = v_venue;
  update public.events set status = 'PUBLISHED' where id = v_event;

  insert into ticketing_private.lab_state (event_id) values (v_event);
end;
$$;
