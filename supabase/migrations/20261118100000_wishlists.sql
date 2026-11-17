-- Wishlist: fans save events they are interested in. Private to each fan.
create table public.wishlist_items (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);
-- PK covers "my wishlist"; this covers the event FK.
create index wishlist_items_event on public.wishlist_items(event_id);

alter table public.wishlist_items enable row level security;
revoke all on public.wishlist_items from public, anon, authenticated;
grant all on public.wishlist_items to service_role;
grant select, delete on public.wishlist_items to authenticated;
-- user_id always comes from the session (column default), never the client.
grant insert (event_id) on public.wishlist_items to authenticated;

create policy wishlist_read_own on public.wishlist_items for select to authenticated
using (user_id = (select auth.uid()));
-- Only events the fan can see (published, or their own organization's drafts).
create policy wishlist_add_own on public.wishlist_items for insert to authenticated
with check (user_id = (select auth.uid()) and ticketing_private.can_read_event(event_id));
create policy wishlist_remove_own on public.wishlist_items for delete to authenticated
using (user_id = (select auth.uid()));
