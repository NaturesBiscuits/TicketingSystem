-- LOCAL DEVELOPMENT ONLY. No passwords, login identities, tokens or service keys.
-- This fixture Auth row has no credentials and cannot sign in. Provision your own
-- local account with scripts/provision-local-organizer.mjs to manage the demo.
begin;
do $$
declare
  owner_id constant uuid := '10000000-0000-4000-8000-000000000001';
  org_id constant uuid := '10000000-0000-4000-8000-000000000010';
begin
  -- The whole seed is atomic, and repeat runs are a no-op even after publication.
  if exists (select 1 from public.organizers where id = org_id) then return; end if;
  insert into auth.users (id, aud, role, raw_user_meta_data, created_at, updated_at)
    values (owner_id, 'authenticated', 'authenticated', '{"name":"Fictional Demo Curator"}', now(), now());
  insert into public.organizers (id, name, slug, description, owner_user_id)
    values (org_id, 'Fictional Nights Collective', 'fictional-nights',
      'Local portfolio fixtures. All events and inventory are demonstrations.', owner_id);
  insert into public.organizer_members (organizer_id, user_id, role) values (org_id, owner_id, 'OWNER');

  insert into public.venues (id, organizer_id, name, slug, description, address, city, capacity)
  values
    ('20000000-0000-4000-8000-000000000001', org_id, 'Harbor Demo Hall', 'harbor-demo-hall',
      'Fictional waterfront venue for portfolio demonstrations.', '1 Fictional Seaside Avenue', 'Pasay', 384),
    ('20000000-0000-4000-8000-000000000002', org_id, 'City Demo Theatre', 'city-demo-theatre',
      'Fictional theatre for portfolio demonstrations.', '2 Fictional Theatre Street', 'Makati', 384);

  insert into public.venue_sections (id, venue_id, name, section_code, sort_order, layout_data)
  select md5(v.id::text || '-' || s.code)::uuid, v.id, s.name, s.code, s.sort_order,
    jsonb_build_object('rows', jsonb_build_array('A','B','C','D','E','F','G','H'), 'seatsPerRow', 16,
      'defaultPrice', s.price)
  from public.venues v cross join (values
    ('FRONT', 'Front', 0, 300000), ('LOWER', 'Lower box', 1, 150000), ('BALCONY', 'Balcony', 2, 80000)
  ) s(code, name, sort_order, price) where v.organizer_id = org_id;

  insert into public.seats (id, section_id, venue_id, row_label, seat_number, x_position, y_position, is_accessible)
  select md5(s.id::text || '-' || r.n || '-' || n.n)::uuid, s.id, s.venue_id,
    chr(64 + r.n), n.n::text, n.n * 28, r.n * 28, r.n = 1 and n.n <= 2
  from public.venue_sections s join public.venues v on v.id = s.venue_id
    cross join generate_series(1, 8) r(n) cross join generate_series(1, 16) n(n)
  where v.organizer_id = org_id;

  insert into public.events (id, organizer_id, venue_id, title, slug, subtitle, description,
    category, poster, featured, starts_at, ends_at)
  select e.id::uuid, org_id, e.venue_id::uuid, e.title, e.slug,
    'A fictional night out', 'Portfolio demonstration. No real event or payment.',
    e.category, e.poster, true,
    date_trunc('day', now()) + e.days * interval '1 day' + interval '11 hours',
    date_trunc('day', now()) + e.days * interval '1 day' + interval '14 hours'
  from (values
    ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'After Hours Demo', 'after-hours-demo', 'Music', 'orange', 7),
    ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'The Last Act Demo', 'last-act-demo', 'Theatre', 'ink', 14),
    ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', 'City Sessions Demo', 'city-sessions-demo', 'Music', 'sage', 21),
    ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000002', 'Unannounced Demo', 'unannounced-demo', 'Comedy', 'rose', 28)
  ) e(id, venue_id, title, slug, category, poster, days);

  insert into public.price_tiers (id, event_id, venue_id, section_id, name, price_minor)
  select md5(e.id::text || '-' || s.id::text)::uuid, e.id, e.venue_id, s.id, s.name,
    case s.section_code when 'FRONT' then 300000 when 'LOWER' then 150000 else 80000 end
  from public.events e join public.venue_sections s on s.venue_id = e.venue_id
  where e.organizer_id = org_id;

  insert into public.event_seats (event_id, seat_id, venue_id, price_tier_id, is_blocked)
  select p.event_id, s.id, s.venue_id, p.id, s.row_label = 'A' and s.seat_number in ('1', '2')
  from public.price_tiers p join public.seats s on s.section_id = p.section_id
  join public.events e on e.id = p.event_id where e.organizer_id = org_id;

  update public.events set status = 'PUBLISHED'
    where organizer_id = org_id and id <> '30000000-0000-4000-8000-000000000004';

  -- "City Sessions Demo" is the high-demand event: a waiting room that lets two
  -- fans shop at a time for one minute each, with four fictional fans already in
  -- line, so a newly joined local account sees the queue move within ~2 minutes.
  update public.events set waiting_room_enabled = true, waiting_room_capacity = 2,
    waiting_room_window_minutes = 1
    where id = '30000000-0000-4000-8000-000000000003';
  insert into auth.users (id, aud, role, raw_user_meta_data, created_at, updated_at)
  select ('10000000-0000-4000-8000-00000000010' || n)::uuid, 'authenticated', 'authenticated',
    jsonb_build_object('name', 'Fictional Fan ' || n), now(), now()
  from generate_series(1, 4) n;
  insert into public.waiting_room_entries (event_id, user_id, joined_at)
  select '30000000-0000-4000-8000-000000000003',
    ('10000000-0000-4000-8000-00000000010' || n)::uuid, now() - make_interval(secs => 10 - n)
  from generate_series(1, 4) n;
end;
$$;
commit;
