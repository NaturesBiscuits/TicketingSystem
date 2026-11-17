-- Phase 2: organizer writes through atomic RPCs.
-- A venue layout (sections + physical seats) and an event's configuration
-- (price tiers + per-seat inventory) are multi-row writes. Doing them in one
-- database function means a failure halfway never leaves half a seat map.
-- Every function re-checks membership; SECURITY DEFINER never implies trust.

-- Waiting-room settings live with the event because organizers configure them
-- in the same form. The queue itself is added in the next migration.
alter table public.events
  add column waiting_room_enabled boolean not null default false,
  add column waiting_room_capacity integer not null default 50
    check (waiting_room_capacity between 1 and 10000),
  add column waiting_room_window_minutes integer not null default 15
    check (waiting_room_window_minutes between 1 and 60);
grant insert (waiting_room_enabled, waiting_room_capacity, waiting_room_window_minutes),
  update (waiting_room_enabled, waiting_room_capacity, waiting_room_window_minutes)
  on public.events to authenticated;

-- Raise an error whose HINT is a stable application error code. The frontend
-- maps the hint to APIError codes instead of parsing message text.
create function ticketing_private.fail(p_code text, p_message text, p_errcode text default 'P0001')
returns void language plpgsql set search_path = '' as $$
begin
  raise exception using message = p_message, hint = p_code, errcode = p_errcode;
end;
$$;
revoke all on function ticketing_private.fail(text, text, text) from public;
grant execute on function ticketing_private.fail(text, text, text) to anon, authenticated, service_role;

create function ticketing_private.slugify(p_value text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(left(trim(both '-' from regexp_replace(lower(coalesce(p_value, '')),
    '[^a-z0-9]+', '-', 'g')), 80), ''), 'item');
$$;
revoke all on function ticketing_private.slugify(text) from public;

-- The organizer workspace the caller edits. A promoted ORGANIZER/ADMIN profile
-- with no membership gets a workspace on first use (via create_organizer, which
-- re-checks the trusted profile role).
create function ticketing_private.workspace_for_caller()
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); org uuid; display_name text;
begin
  if actor is null then
    perform ticketing_private.fail('UNAUTHENTICATED', 'Sign in to manage events.', '42501');
  end if;
  select m.organizer_id into org from public.organizer_members m
    join public.organizers o on o.id = m.organizer_id
    where m.user_id = actor and m.role in ('OWNER', 'EDITOR')
    order by (m.role = 'OWNER') desc, o.created_at, o.id limit 1;
  if org is not null then return org; end if;
  select name into display_name from public.profiles where id = actor;
  return public.create_organizer(
    left(coalesce(display_name, 'Organizer') || ' Events', 100),
    ticketing_private.slugify(display_name) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6),
    '');
end;
$$;
revoke all on function ticketing_private.workspace_for_caller() from public;

-- Venue layout. Payload:
-- {name, city, address, description,
--  sections: [{name, rows: ["A","B"], seatsPerRow, defaultPrice}]}
create function public.save_venue(p_venue_id uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  org uuid; venue uuid := p_venue_id; s jsonb; s_index integer := 0; section uuid;
  new_layout jsonb := '[]'::jsonb; old_layout jsonb; total integer := 0;
  row_count integer; per_row integer; price bigint;
begin
  if jsonb_typeof(p_payload -> 'sections') is distinct from 'array'
    or jsonb_array_length(p_payload -> 'sections') not between 1 and 5 then
    perform ticketing_private.fail('INVALID_REQUEST', 'Add between 1 and 5 sections.');
  end if;
  for s in select value from jsonb_array_elements(p_payload -> 'sections') loop
    if jsonb_typeof(s -> 'rows') is distinct from 'array' then
      perform ticketing_private.fail('INVALID_REQUEST', 'Each section needs rows.');
    end if;
    row_count := jsonb_array_length(s -> 'rows');
    -- Missing values become invalid ones so the checks below cannot pass on NULL.
    per_row := coalesce((s ->> 'seatsPerRow')::integer, 0);
    price := coalesce((s ->> 'defaultPrice')::bigint, -1);
    if length(trim(coalesce(s ->> 'name', ''))) not between 1 and 100
      or row_count not between 1 and 10
      or per_row not between 1 and 16
      or price not between 0 and 9007199254740991
      or exists (select 1 from jsonb_array_elements_text(s -> 'rows') r(v) where v !~ '^[A-Z]{1,2}$')
      or (select count(distinct v) from jsonb_array_elements_text(s -> 'rows') r(v)) <> row_count then
      perform ticketing_private.fail('INVALID_REQUEST', 'Check the section names, rows (A-Z, unique), seats per row (1-16) and prices.');
    end if;
    total := total + row_count * per_row;
    new_layout := new_layout || jsonb_build_array(jsonb_build_object(
      'name', trim(s ->> 'name'), 'rows', s -> 'rows', 'seatsPerRow', per_row, 'defaultPrice', price));
  end loop;

  if venue is null then
    org := ticketing_private.workspace_for_caller();
    insert into public.venues (organizer_id, name, slug, description, address, city, capacity)
    values (org, trim(p_payload ->> 'name'),
      ticketing_private.slugify(p_payload ->> 'name') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6),
      coalesce(trim(p_payload ->> 'description'), ''), trim(p_payload ->> 'address'),
      trim(p_payload ->> 'city'), total)
    returning id into venue;
  else
    select organizer_id into org from public.venues where id = venue for update;
    if org is null or not ticketing_private.can_edit(org) then
      perform ticketing_private.fail('NOT_FOUND', 'Venue not found.');
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('name', name, 'rows', layout_data -> 'rows',
      'seatsPerRow', (layout_data ->> 'seatsPerRow')::integer,
      'defaultPrice', (layout_data ->> 'defaultPrice')::bigint) order by sort_order), '[]'::jsonb)
      into old_layout from public.venue_sections where venue_id = venue;
    if old_layout is distinct from new_layout then
      -- Rebuild the layout. guard_layout rejects this once any event has
      -- inventory here, so sold or held seats can never be rewritten.
      delete from public.seats where venue_id = venue;
      delete from public.venue_sections where venue_id = venue;
    end if;
    update public.venues set name = trim(p_payload ->> 'name'),
      description = coalesce(trim(p_payload ->> 'description'), ''),
      address = trim(p_payload ->> 'address'), city = trim(p_payload ->> 'city'),
      capacity = greatest(total, capacity)
    where id = venue;
    if old_layout is not distinct from new_layout then return venue; end if;
    update public.venues set capacity = total where id = venue;
  end if;

  for s in select value from jsonb_array_elements(new_layout) loop
    insert into public.venue_sections (venue_id, name, section_code, sort_order, layout_data)
    values (venue, s ->> 'name', 'S' || (s_index + 1), s_index,
      jsonb_build_object('rows', s -> 'rows', 'seatsPerRow', (s ->> 'seatsPerRow')::integer,
        'defaultPrice', (s ->> 'defaultPrice')::bigint))
    returning id into section;
    insert into public.seats (section_id, venue_id, row_label, seat_number, x_position, y_position)
    select section, venue, r.v, n::text, n * 28, r.i * 28
    from jsonb_array_elements_text(s -> 'rows') with ordinality r(v, i)
    cross join generate_series(1, (s ->> 'seatsPerRow')::integer) n;
    s_index := s_index + 1;
  end loop;
  return venue;
end;
$$;
revoke all on function public.save_venue(uuid, jsonb) from public, anon;
grant execute on function public.save_venue(uuid, jsonb) to authenticated;

-- Event + tiers + inventory. Payload:
-- {title, subtitle, description, category, startsAt, endsAt?, venueId, status,
--  poster, featured, sectionPrices: {sectionId: priceMinor},
--  waitingRoom: {enabled, capacity, windowMinutes}}
create function public.save_event(p_event_id uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  ev uuid := p_event_id; v_venue uuid := (p_payload ->> 'venueId')::uuid;
  v_org uuid; current_row public.events%rowtype;
  starts timestamptz := (p_payload ->> 'startsAt')::timestamptz;
  ends timestamptz := coalesce((p_payload ->> 'endsAt')::timestamptz, (p_payload ->> 'startsAt')::timestamptz + interval '3 hours');
  wanted_status text := coalesce(p_payload ->> 'status', 'DRAFT');
  prices jsonb := coalesce(p_payload -> 'sectionPrices', '{}'::jsonb);
  wr jsonb := coalesce(p_payload -> 'waitingRoom', '{}'::jsonb);
  rebuild boolean := false;
begin
  select organizer_id into v_org from public.venues where id = v_venue;
  if v_org is null or not ticketing_private.can_edit(v_org) then
    perform ticketing_private.fail('INVALID_REQUEST', 'Choose one of your venues.');
  end if;
  if wanted_status not in ('DRAFT', 'PUBLISHED', 'CANCELLED') then
    perform ticketing_private.fail('INVALID_REQUEST', 'Unsupported event status.');
  end if;
  if exists (select 1 from jsonb_each_text(prices) p(k, v)
    where v !~ '^[0-9]{1,16}$' or v::bigint > 9007199254740991) then
    perform ticketing_private.fail('INVALID_REQUEST', 'Ticket prices must be whole centavos of zero or more.');
  end if;

  if ev is null then
    if starts is null or starts <= now() then
      perform ticketing_private.fail('INVALID_REQUEST', 'Choose a future event date.');
    end if;
    insert into public.events (organizer_id, venue_id, title, slug, subtitle, description, category,
      poster, featured, starts_at, ends_at, status,
      waiting_room_enabled, waiting_room_capacity, waiting_room_window_minutes)
    values (v_org, v_venue, trim(p_payload ->> 'title'),
      ticketing_private.slugify(p_payload ->> 'title') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6),
      coalesce(trim(p_payload ->> 'subtitle'), ''), coalesce(trim(p_payload ->> 'description'), ''),
      p_payload ->> 'category', coalesce(p_payload ->> 'poster', 'orange'),
      coalesce((p_payload ->> 'featured')::boolean, false), starts, ends, 'DRAFT',
      coalesce((wr ->> 'enabled')::boolean, false), coalesce((wr ->> 'capacity')::integer, 50),
      coalesce((wr ->> 'windowMinutes')::integer, 15))
    returning id into ev;
    rebuild := true;
  else
    select * into current_row from public.events where id = ev for update;
    if not found or not ticketing_private.can_edit(current_row.organizer_id) then
      perform ticketing_private.fail('NOT_FOUND', 'Event not found.');
    end if;
    if current_row.published_at is not null then
      -- Identity, schedule and pricing are frozen after publication (guard_event
      -- and guard_event_configuration enforce it); reject price edits clearly.
      if exists (select 1 from public.price_tiers t, jsonb_each_text(prices) p(k, v)
        where t.event_id = ev and t.section_id::text = p.k and t.price_minor <> p.v::bigint) then
        perform ticketing_private.fail('INVALID_REQUEST', 'Published ticket prices cannot change.');
      end if;
    elsif current_row.venue_id <> v_venue then
      delete from public.event_seats where event_id = ev;
      delete from public.price_tiers where event_id = ev;
      rebuild := true;
    end if;
    update public.events set venue_id = v_venue, title = trim(p_payload ->> 'title'),
      subtitle = coalesce(trim(p_payload ->> 'subtitle'), ''),
      description = coalesce(trim(p_payload ->> 'description'), ''),
      category = p_payload ->> 'category', poster = coalesce(p_payload ->> 'poster', poster),
      featured = coalesce((p_payload ->> 'featured')::boolean, featured),
      starts_at = coalesce(starts, starts_at),
      ends_at = case when starts is null then ends_at else ends end,
      waiting_room_enabled = coalesce((wr ->> 'enabled')::boolean, waiting_room_enabled),
      waiting_room_capacity = coalesce((wr ->> 'capacity')::integer, waiting_room_capacity),
      waiting_room_window_minutes = coalesce((wr ->> 'windowMinutes')::integer, waiting_room_window_minutes)
    where id = ev;
    if current_row.published_at is null and not rebuild then
      update public.price_tiers t set price_minor = p.v::bigint
      from jsonb_each_text(prices) p(k, v)
      where t.event_id = ev and t.section_id::text = p.k and t.price_minor <> p.v::bigint;
    end if;
  end if;

  if rebuild then
    insert into public.price_tiers (event_id, venue_id, section_id, name, price_minor)
    select ev, v_venue, s.id, s.name,
      coalesce((prices ->> s.id::text)::bigint, (s.layout_data ->> 'defaultPrice')::bigint, 0)
    from public.venue_sections s where s.venue_id = v_venue;
    insert into public.event_seats (event_id, seat_id, venue_id, price_tier_id)
    select ev, st.id, v_venue, t.id
    from public.seats st join public.price_tiers t on t.event_id = ev and t.section_id = st.section_id
    where st.venue_id = v_venue;
  end if;

  update public.events set status = wanted_status where id = ev and status <> wanted_status;
  return ev;
end;
$$;
revoke all on function public.save_event(uuid, jsonb) from public, anon;
grant execute on function public.save_event(uuid, jsonb) to authenticated;
