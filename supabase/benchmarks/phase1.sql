-- Local fixture only. These queries do not claim production-scale performance.
-- LIMIT/OFFSET models the existing page/pageSize contract; Phase 2 can use keyset
-- pagination if large offsets become measurable. Never load layouts for cards.
begin;
set local role anon;
explain (analyze, buffers)
select id, slug, title, category, starts_at, venue_id, poster
from public.events
where status = 'PUBLISHED' and starts_at >= now()
order by starts_at, id limit 20 offset 0;
explain (analyze, buffers)
select event_id, seat_id, price_tier_id, status, is_blocked
from public.seat_availability
where event_id = '30000000-0000-4000-8000-000000000001';
rollback;
