create table public.venues (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.organizers(id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 150),
  slug text not null check (length(slug) between 2 and 120 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '',
  address text not null check (length(trim(address)) > 0),
  city text not null check (length(trim(city)) > 0),
  country text not null default 'PH' check (country ~ '^[A-Z]{2}$'),
  timezone text not null default 'Asia/Manila',
  capacity integer not null check (capacity >= 0),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'ARCHIVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organizer_id, slug),
  unique (id, organizer_id)
);
create table public.venue_sections (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 100),
  section_code text not null check (section_code ~ '^[A-Z0-9_-]{1,20}$'),
  sort_order integer not null default 0 check (sort_order >= 0),
  layout_data jsonb check (layout_data is null or jsonb_typeof(layout_data) = 'object'),
  created_at timestamptz not null default now(),
  unique (venue_id, section_code),
  unique (id, venue_id)
);
create table public.seats (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null,
  venue_id uuid not null,
  row_label text not null check (length(trim(row_label)) between 1 and 12),
  seat_number text not null check (length(trim(seat_number)) between 1 and 12),
  x_position numeric not null default 0 check (x_position between -100000 and 100000),
  y_position numeric not null default 0 check (y_position between -100000 and 100000),
  is_accessible boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (section_id, venue_id) references public.venue_sections(id, venue_id) on delete restrict,
  unique (section_id, row_label, seat_number),
  unique (id, venue_id)
);
create index seats_by_venue on public.seats(venue_id);
create trigger venues_updated_at before update on public.venues
for each row execute function ticketing_private.set_updated_at();

create function ticketing_private.validate_venue()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Use a valid IANA timezone' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.capacity < (select count(*) from public.seats where venue_id = old.id) then
    raise exception 'Capacity cannot be less than the physical seat count' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function ticketing_private.validate_venue() from public;
create trigger venues_validate before insert or update on public.venues
for each row execute function ticketing_private.validate_venue();
