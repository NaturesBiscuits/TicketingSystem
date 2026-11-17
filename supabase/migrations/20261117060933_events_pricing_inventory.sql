create table public.events (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.organizers(id) on delete restrict,
  venue_id uuid not null,
  title text not null check (length(trim(title)) between 2 and 200),
  slug text not null unique check (length(slug) between 2 and 150 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  subtitle text not null default '',
  description text not null default '',
  category text not null check (category in ('Music', 'Sports', 'Theatre', 'Comedy', 'Arts')),
  banner_url text,
  poster text not null default 'orange' check (poster in ('orange', 'ink', 'sage', 'rose')),
  featured boolean not null default false,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  currency text not null default 'PHP' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (venue_id, organizer_id) references public.venues(id, organizer_id) on delete restrict,
  check (ends_at > starts_at),
  unique (id, venue_id)
);
create table public.price_tiers (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null,
  venue_id uuid not null,
  -- Optional section default; individual event_seats may override the tier.
  section_id uuid,
  name text not null check (length(trim(name)) between 1 and 100),
  price_minor bigint not null check (price_minor between 0 and 9007199254740991),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (event_id, venue_id) references public.events(id, venue_id) on delete restrict,
  foreign key (section_id, venue_id) references public.venue_sections(id, venue_id) on delete restrict,
  unique (event_id, name),
  unique (id, event_id)
);
create unique index price_tiers_section_default on public.price_tiers(event_id, section_id)
where section_id is not null;
create table public.event_seats (
  event_id uuid not null,
  seat_id uuid not null,
  venue_id uuid not null,
  price_tier_id uuid not null,
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE', 'HELD', 'SOLD')),
  -- Configuration exclusion, not a fabricated booking or a permanent fake hold.
  is_blocked boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (event_id, seat_id),
  foreign key (event_id, venue_id) references public.events(id, venue_id) on delete restrict,
  foreign key (seat_id, venue_id) references public.seats(id, venue_id) on delete restrict,
  foreign key (price_tier_id, event_id) references public.price_tiers(id, event_id) on delete restrict,
  -- Phase 3 will replace this with reservation FKs and hold-state constraints.
  constraint event_seats_phase1_no_bookings check (status = 'AVAILABLE')
);
create trigger events_updated_at before update on public.events
for each row execute function ticketing_private.set_updated_at();
create trigger price_tiers_updated_at before update on public.price_tiers
for each row execute function ticketing_private.set_updated_at();

create function ticketing_private.guard_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if tg_op = 'DELETE' then
    if old.published_at is not null then
      raise exception 'Published events must be cancelled or completed, not deleted' using errcode = '23514';
    end if;
    return old;
  end if;
  select status into v_status from public.venues where id = new.venue_id for update;
  if v_status is distinct from 'ACTIVE' and new.status = 'PUBLISHED' then
    raise exception 'Only active venues may publish events' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if new.organizer_id <> old.organizer_id then
      raise exception 'Event organizer cannot change' using errcode = '23514';
    end if;
    if new.venue_id <> old.venue_id and exists (select 1 from public.event_seats where event_id = old.id) then
      raise exception 'An event with inventory cannot change venue' using errcode = '23514';
    end if;
    if old.published_at is not null and (
      row(new.venue_id, new.title, new.starts_at, new.ends_at, new.currency)
        is distinct from row(old.venue_id, old.title, old.starts_at, old.ends_at, old.currency)
      or new.status = 'DRAFT'
    ) then raise exception 'Published event identity and schedule are immutable' using errcode = '23514'; end if;
    new.published_at := old.published_at;
  else new.published_at := null;
  end if;
  if new.status = 'PUBLISHED' and new.published_at is null then
    if not exists (select 1 from public.event_seats where event_id = new.id) then
      raise exception 'Create priced seat inventory before publishing' using errcode = '23514';
    end if;
    new.published_at := now();
  end if;
  return new;
end;
$$;
revoke all on function ticketing_private.guard_event() from public;
create trigger events_guard before insert or update or delete on public.events
for each row execute function ticketing_private.guard_event();

create function ticketing_private.guard_layout()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target uuid; max_seats integer;
begin
  target := case when tg_op = 'DELETE' then old.venue_id else new.venue_id end;
  select capacity into max_seats from public.venues where id = target for update;
  if tg_op = 'UPDATE' and (new.id <> old.id or new.venue_id <> old.venue_id) then
    raise exception 'Layout identity cannot change' using errcode = '23514';
  end if;
  if exists (select 1 from public.events where venue_id = target and published_at is not null)
     or exists (select 1 from public.event_seats where venue_id = target) then
    raise exception 'Layout with inventory or published events is immutable; create another venue configuration' using errcode = '23514';
  end if;
  if tg_table_name = 'seats' and tg_op = 'INSERT'
    and (select count(*) from public.seats where venue_id = target) >= max_seats then
    raise exception 'Seat count exceeds venue capacity' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function ticketing_private.guard_layout() from public;
create trigger sections_guard before insert or update or delete on public.venue_sections
for each row execute function ticketing_private.guard_layout();
create trigger seats_guard before insert or update or delete on public.seats
for each row execute function ticketing_private.guard_layout();

create function ticketing_private.guard_venue_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.organizer_id <> old.organizer_id then
    raise exception 'Venue organizer cannot change' using errcode = '23514';
  end if;
  if exists (select 1 from public.events where venue_id = old.id and published_at is not null)
    and row(new.name, new.address, new.city, new.country, new.timezone, new.capacity)
      is distinct from row(old.name, old.address, old.city, old.country, old.timezone, old.capacity) then
    raise exception 'Preserve venue details referenced by published events' using errcode = '23514';
  end if;
  if new.status = 'ARCHIVED' and exists (
    select 1 from public.events where venue_id = old.id and status = 'PUBLISHED'
  ) then raise exception 'Cancel or complete published events before archiving the venue' using errcode = '23514'; end if;
  return new;
end;
$$;
revoke all on function ticketing_private.guard_venue_history() from public;
create trigger venues_history before update on public.venues
for each row execute function ticketing_private.guard_venue_history();

create function ticketing_private.guard_event_configuration()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target uuid; first_publication timestamptz;
begin
  target := case when tg_op = 'DELETE' then old.event_id else new.event_id end;
  -- Serialize changes with venue layout updates and event publication.
  perform 1 from public.venues where id = (
    select venue_id from public.events where id = target
  ) for update;
  select published_at into first_publication from public.events where id = target for update;
  if first_publication is not null then
    raise exception 'Published event pricing and inventory are immutable' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (
    new.event_id <> old.event_id or new.venue_id <> old.venue_id
  ) then raise exception 'Event configuration cannot move between events' using errcode = '23514'; end if;
  if tg_table_name = 'event_seats' and tg_op = 'UPDATE' then
    if new.seat_id <> old.seat_id then
      raise exception 'Inventory seat identity cannot change' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function ticketing_private.guard_event_configuration() from public;
create trigger tiers_guard before insert or update or delete on public.price_tiers
for each row execute function ticketing_private.guard_event_configuration();
create trigger inventory_guard before insert or update or delete on public.event_seats
for each row execute function ticketing_private.guard_event_configuration();
