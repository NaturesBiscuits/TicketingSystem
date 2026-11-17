-- Keep policy helpers outside exposed API schemas, with fixed search paths.
create function ticketing_private.is_member(p_organizer_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organizer_members
    where organizer_id = p_organizer_id and user_id = (select auth.uid()));
$$;
create function ticketing_private.can_edit(p_organizer_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organizer_members
    where organizer_id = p_organizer_id and user_id = (select auth.uid())
      and role in ('OWNER', 'EDITOR'));
$$;
create function ticketing_private.can_read_event(p_event_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.events
    where id = p_event_id and (status = 'PUBLISHED' or ticketing_private.is_member(organizer_id)));
$$;
create function ticketing_private.can_edit_event(p_event_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.events
    where id = p_event_id and ticketing_private.can_edit(organizer_id));
$$;
create function ticketing_private.can_read_venue(p_venue_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.venues v where v.id = p_venue_id and (
    ticketing_private.is_member(v.organizer_id) or exists (
      select 1 from public.events e where e.venue_id = v.id and e.status = 'PUBLISHED'
    )));
$$;
create function ticketing_private.can_edit_venue(p_venue_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.venues where id = p_venue_id and ticketing_private.can_edit(organizer_id));
$$;
revoke all on function ticketing_private.is_member(uuid), ticketing_private.can_edit(uuid),
  ticketing_private.can_read_event(uuid), ticketing_private.can_edit_event(uuid),
  ticketing_private.can_read_venue(uuid), ticketing_private.can_edit_venue(uuid) from public;
grant execute on function ticketing_private.is_member(uuid), ticketing_private.can_edit(uuid),
  ticketing_private.can_read_event(uuid), ticketing_private.can_edit_event(uuid),
  ticketing_private.can_read_venue(uuid), ticketing_private.can_edit_venue(uuid) to anon, authenticated;

-- Explicit grants also protect hosted projects that automatically grant new tables.
revoke all on public.organizers, public.organizer_members, public.venues,
  public.venue_sections, public.seats, public.events, public.price_tiers,
  public.event_seats from public, anon, authenticated;
grant all on public.organizers, public.organizer_members, public.venues,
  public.venue_sections, public.seats, public.events, public.price_tiers,
  public.event_seats to service_role;
grant select on public.organizers, public.organizer_members to authenticated;
grant update (name, slug, description) on public.organizers to authenticated;
grant select on public.venues, public.venue_sections, public.seats,
  public.events, public.price_tiers to anon, authenticated;
grant select (event_id, seat_id, venue_id, price_tier_id, status, is_blocked)
  on public.event_seats to anon, authenticated;
grant insert (id, organizer_id, name, slug, description, address, city, country, timezone, capacity, status)
  on public.venues to authenticated;
grant update (name, slug, description, address, city, country, timezone, capacity, status)
  on public.venues to authenticated;
grant delete on public.venues to authenticated;
grant insert (id, venue_id, name, section_code, sort_order, layout_data)
  on public.venue_sections to authenticated;
grant update (name, section_code, sort_order, layout_data) on public.venue_sections to authenticated;
grant delete on public.venue_sections to authenticated;
grant insert (id, section_id, venue_id, row_label, seat_number, x_position, y_position, is_accessible)
  on public.seats to authenticated;
grant update (row_label, seat_number, x_position, y_position, is_accessible) on public.seats to authenticated;
grant delete on public.seats to authenticated;
grant insert (id, organizer_id, venue_id, title, slug, subtitle, description, category,
  banner_url, poster, featured, starts_at, ends_at, currency, status) on public.events to authenticated;
grant update (venue_id, title, slug, subtitle, description, category, banner_url, poster,
  featured, starts_at, ends_at, currency, status) on public.events to authenticated;
grant delete on public.events to authenticated;
grant insert (id, event_id, venue_id, section_id, name, price_minor) on public.price_tiers to authenticated;
grant update (section_id, name, price_minor) on public.price_tiers to authenticated;
grant delete on public.price_tiers to authenticated;
grant insert (event_id, seat_id, venue_id, price_tier_id, is_blocked) on public.event_seats to authenticated;
grant update (price_tier_id, is_blocked) on public.event_seats to authenticated;
grant delete on public.event_seats to authenticated;

alter table public.organizers enable row level security;
alter table public.organizer_members enable row level security;
alter table public.venues enable row level security;
alter table public.venue_sections enable row level security;
alter table public.seats enable row level security;
alter table public.events enable row level security;
alter table public.price_tiers enable row level security;
alter table public.event_seats enable row level security;

create policy organizers_read_members on public.organizers for select to authenticated
using (ticketing_private.is_member(id));
create policy organizers_update_owner on public.organizers for update to authenticated
using (owner_user_id = (select auth.uid())) with check (owner_user_id = (select auth.uid()));
create policy memberships_read_members on public.organizer_members for select to authenticated
using (ticketing_private.is_member(organizer_id));
-- No direct membership writes: only the narrowly scoped owner RPC above.
create policy venues_read on public.venues for select to anon, authenticated
using (ticketing_private.can_read_venue(id));
create policy venues_insert on public.venues for insert to authenticated
with check (ticketing_private.can_edit(organizer_id));
create policy venues_update on public.venues for update to authenticated
using (ticketing_private.can_edit(organizer_id)) with check (ticketing_private.can_edit(organizer_id));
create policy venues_delete on public.venues for delete to authenticated
using (ticketing_private.can_edit(organizer_id));
create policy sections_read on public.venue_sections for select to anon, authenticated
using (ticketing_private.can_read_venue(venue_id));
create policy sections_insert on public.venue_sections for insert to authenticated
with check (ticketing_private.can_edit_venue(venue_id));
create policy sections_update on public.venue_sections for update to authenticated
using (ticketing_private.can_edit_venue(venue_id)) with check (ticketing_private.can_edit_venue(venue_id));
create policy sections_delete on public.venue_sections for delete to authenticated
using (ticketing_private.can_edit_venue(venue_id));
create policy seats_read on public.seats for select to anon, authenticated
using (ticketing_private.can_read_venue(venue_id));
create policy seats_insert on public.seats for insert to authenticated
with check (ticketing_private.can_edit_venue(venue_id));
create policy seats_update on public.seats for update to authenticated
using (ticketing_private.can_edit_venue(venue_id)) with check (ticketing_private.can_edit_venue(venue_id));
create policy seats_delete on public.seats for delete to authenticated
using (ticketing_private.can_edit_venue(venue_id));
create policy events_read on public.events for select to anon, authenticated
using (status = 'PUBLISHED' or ticketing_private.is_member(organizer_id));
create policy events_insert on public.events for insert to authenticated
with check (ticketing_private.can_edit(organizer_id));
create policy events_update on public.events for update to authenticated
using (ticketing_private.can_edit(organizer_id)) with check (ticketing_private.can_edit(organizer_id));
create policy events_delete on public.events for delete to authenticated
using (ticketing_private.can_edit(organizer_id));
create policy tiers_read on public.price_tiers for select to anon, authenticated
using (ticketing_private.can_read_event(event_id));
create policy tiers_insert on public.price_tiers for insert to authenticated
with check (ticketing_private.can_edit_event(event_id));
create policy tiers_update on public.price_tiers for update to authenticated
using (ticketing_private.can_edit_event(event_id)) with check (ticketing_private.can_edit_event(event_id));
create policy tiers_delete on public.price_tiers for delete to authenticated
using (ticketing_private.can_edit_event(event_id));
create policy inventory_read on public.event_seats for select to anon, authenticated
using (ticketing_private.can_read_event(event_id));
create policy inventory_insert on public.event_seats for insert to authenticated
with check (ticketing_private.can_edit_event(event_id));
create policy inventory_update on public.event_seats for update to authenticated
using (ticketing_private.can_edit_event(event_id)) with check (ticketing_private.can_edit_event(event_id));
create policy inventory_delete on public.event_seats for delete to authenticated
using (ticketing_private.can_edit_event(event_id));

create view public.seat_availability with (security_invoker = true) as
select event_id, seat_id, price_tier_id, status, is_blocked from public.event_seats;
revoke all on public.seat_availability from public, anon, authenticated;
grant select on public.seat_availability to anon, authenticated, service_role;
comment on view public.seat_availability is
  'Public availability projection. Never add hold owners, reservation IDs or order data.';

-- PK/UNIQUE indexes already cover organizer->venues, venue->sections,
-- section/row/seat lookup and event+seat lookup. Do not duplicate those indexes.
create index events_published_start on public.events(starts_at, id) where status = 'PUBLISHED';
create index events_organizer_start on public.events(organizer_id, starts_at, id);
create index events_venue on public.events(venue_id);
create index price_tiers_section on public.price_tiers(section_id, venue_id) where section_id is not null;
create index event_seats_status on public.event_seats(event_id, status);
create index event_seats_seat on public.event_seats(seat_id, venue_id);
create index event_seats_tier on public.event_seats(price_tier_id, event_id);
create index event_seats_venue on public.event_seats(venue_id);
