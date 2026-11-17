-- Demo catalogue for a HOSTED portfolio project (also works locally).
-- Recreates the app's built-in mock catalogue as real rows: 3 fictional venues
-- and 12 upcoming fictional events, with priced seat inventory. No fans,
-- tickets, orders, passwords or keys. Idempotent: a second run is a no-op.
--
--   pnpm dlx supabase@3.1.0 db query --remote --file supabase/demo-catalog.sql
--
-- Owner: a credential-less "Demo Box Office" Auth row (no email, no password,
-- cannot sign in), like the local seed's fixture owner. Your own account stays
-- a normal customer unless you promote it.
-- A single DO statement is one transaction: it all lands or none of it does.
do $$
declare
  owner_id constant uuid := 'd0000000-0000-4000-8000-000000000001';
  org_id constant uuid := 'd0000000-0000-4000-8000-000000000010';
  ev record;
begin
  if exists (select 1 from public.organizers where id = org_id) then
    raise notice 'Demo catalogue already present; nothing to do.';
    return;
  end if;
  insert into auth.users (id, aud, role, raw_user_meta_data, created_at, updated_at)
    values (owner_id, 'authenticated', 'authenticated', '{"name":"Demo Box Office"}', now(), now())
    on conflict (id) do nothing;
  insert into public.organizers (id, name, slug, description, owner_user_id)
    values (org_id, 'Demo Box Office', 'demo-box-office',
      'Fictional organizer for portfolio demonstrations. No real events or payments.', owner_id);
  insert into public.organizer_members (organizer_id, user_id, role) values (org_id, owner_id, 'OWNER');

  -- Venues (same names, sections and prices as the app's mock catalogue).
  insert into public.venues (id, organizer_id, name, slug, description, address, city, capacity)
  select md5('venue-' || v.slug)::uuid, org_id, v.name, v.slug, v.description, v.address, v.city, v.capacity
  from (values
    ('harbor-arena', 'Harbor Arena', 'A waterfront arena made for big nights and even bigger singalongs.',
      'Seaside Boulevard, Pasay, Metro Manila', 'Pasay', 100),
    ('city-theatre', 'The City Theatre', 'An intimate room for stories, standing ovations, and the occasional encore.',
      'Legazpi Street, Makati, Metro Manila', 'Makati', 36),
    ('garden-stage', 'Garden Stage', 'Open skies, good company, and a stage tucked into the green.',
      'East Avenue, Quezon City, Metro Manila', 'Quezon City', 54)
  ) v(slug, name, description, address, city, capacity);

  insert into public.venue_sections (id, venue_id, name, section_code, sort_order, layout_data)
  select md5('section-' || s.venue || '-' || s.code)::uuid, md5('venue-' || s.venue)::uuid, s.name, upper(s.code), s.ord,
    jsonb_build_object('rows', to_jsonb(s.rows), 'seatsPerRow', s.per_row, 'defaultPrice', s.price)
  from (values
    ('harbor-arena', 'floor', 'Floor', 0, array['A','B','C','D'], 10, 450000),
    ('harbor-arena', 'lower', 'Lower box', 1, array['E','F','G'], 12, 280000),
    ('harbor-arena', 'upper', 'Upper box', 2, array['H','I'], 12, 150000),
    ('city-theatre', 'orchestra', 'Orchestra', 0, array['A','B','C'], 8, 180000),
    ('city-theatre', 'balcony', 'Balcony', 1, array['D','E'], 6, 95000),
    ('garden-stage', 'front', 'Front lawn', 0, array['A','B','C'], 8, 220000),
    ('garden-stage', 'garden', 'Garden seats', 1, array['D','E','F'], 10, 120000)
  ) s(venue, code, name, ord, rows, per_row, price);

  insert into public.seats (id, section_id, venue_id, row_label, seat_number, x_position, y_position)
  select md5(sec.id::text || '-' || r.label || '-' || n)::uuid, sec.id, sec.venue_id, r.label, n::text, n * 28, r.i * 28
  from public.venue_sections sec
  join public.venues v on v.id = sec.venue_id and v.organizer_id = org_id
  cross join lateral jsonb_array_elements_text(sec.layout_data -> 'rows') with ordinality r(label, i)
  cross join lateral generate_series(1, (sec.layout_data ->> 'seatsPerRow')::integer) n;

  -- Events: dates are relative to when this runs (19:00 Manila time).
  for ev in select * from (values
    ('after-hours', 'AFTER HOURS', 'Music', 'harbor-arena', 14, 'orange', true),
    ('city-sessions', 'CITY SESSIONS', 'Music', 'garden-stage', 7, 'sage', true),
    ('the-last-act', 'THE LAST ACT', 'Theatre', 'city-theatre', 10, 'ink', true),
    ('courtside', 'COURTSIDE', 'Sports', 'harbor-arena', 5, 'rose', false),
    ('laugh-track', 'LAUGH TRACK', 'Comedy', 'city-theatre', 12, 'orange', false),
    ('out-of-office', 'OUT OF OFFICE', 'Music', 'garden-stage', 21, 'ink', false),
    ('in-full-colour', 'IN FULL COLOUR', 'Arts', 'garden-stage', 18, 'sage', false),
    ('a-little-jazz', 'A LITTLE JAZZ', 'Music', 'city-theatre', 24, 'rose', false),
    ('weekend-league', 'WEEKEND LEAGUE', 'Sports', 'harbor-arena', 28, 'sage', false),
    ('curtain-call', 'CURTAIN CALL', 'Theatre', 'city-theatre', 32, 'rose', false),
    ('open-mic', 'OPEN MIC', 'Comedy', 'garden-stage', 35, 'ink', false),
    ('night-shift', 'NIGHT SHIFT', 'Music', 'harbor-arena', 40, 'orange', false)
  ) e(slug, title, category, venue, days, poster, featured)
  loop
    insert into public.events (id, organizer_id, venue_id, title, slug, subtitle, description, category,
      poster, featured, starts_at, ends_at, waiting_room_enabled, waiting_room_capacity, waiting_room_window_minutes)
    values (md5('event-' || ev.slug)::uuid, org_id, md5('venue-' || ev.venue)::uuid, ev.title, ev.slug,
      case when ev.category = 'Music' then 'Live, loud & together' else 'Be there for the moment' end,
      ev.title || ' brings a night to remember to the city. Take your pick of seats, bring your favorite people, and experience it together. Doors open one hour before the event. All seating is reserved; please arrive early and have your ticket ready.',
      ev.category, ev.poster, ev.featured,
      ((now() at time zone 'Asia/Manila')::date + ev.days + time '19:00') at time zone 'Asia/Manila',
      ((now() at time zone 'Asia/Manila')::date + ev.days + time '22:00') at time zone 'Asia/Manila',
      -- The headline show uses the waiting room: 2 fans shop at once, 10 minutes each.
      ev.slug = 'after-hours', 2, 10);
  end loop;

  insert into public.price_tiers (id, event_id, venue_id, section_id, name, price_minor)
  select md5(e.id::text || '-' || s.id::text)::uuid, e.id, e.venue_id, s.id, s.name, (s.layout_data ->> 'defaultPrice')::bigint
  from public.events e join public.venue_sections s on s.venue_id = e.venue_id
  where e.organizer_id = org_id;

  insert into public.event_seats (event_id, seat_id, venue_id, price_tier_id)
  select t.event_id, st.id, st.venue_id, t.id
  from public.price_tiers t join public.seats st on st.section_id = t.section_id
  join public.events e on e.id = t.event_id where e.organizer_id = org_id;

  update public.events set status = 'PUBLISHED' where organizer_id = org_id;
end;
$$;
