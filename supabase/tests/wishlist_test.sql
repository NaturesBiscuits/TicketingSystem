-- Wishlist privacy and integrity. Rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id, aud, role, raw_user_meta_data) values
  ('71000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', '{"name":"Wish Alpha"}'),
  ('71000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', '{"name":"Wish Bravo"}');

select ok((select relrowsecurity from pg_class where oid = 'public.wishlist_items'::regclass), 'Wishlist enables RLS');

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select * from public.wishlist_items$$, '42501', null, 'Anonymous visitors have no wishlist access');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000001', true);
select lives_ok($$insert into public.wishlist_items (event_id) values ('30000000-0000-4000-8000-000000000001')$$, 'A fan saves a published event');
select is((select user_id from public.wishlist_items), '71000000-0000-4000-8000-000000000001'::uuid, 'The owner comes from the session');
select throws_ok($$insert into public.wishlist_items (event_id) values ('30000000-0000-4000-8000-000000000001')$$, '23505', null, 'An event is saved only once');
select throws_ok($$insert into public.wishlist_items (user_id, event_id) values ('71000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002')$$, '42501', null, 'Fans cannot save on behalf of someone else');
select throws_ok($$insert into public.wishlist_items (event_id) values ('30000000-0000-4000-8000-000000000004')$$, '42501', null, 'Unpublished events cannot be saved');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000002', true);
select is((select count(*)::int from public.wishlist_items), 0, 'Fans cannot see another fan''s wishlist');
with removed as (delete from public.wishlist_items returning event_id)
  select is((select count(*)::int from removed), 0, 'Fans cannot remove another fan''s saved events');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000001', true);
with removed as (delete from public.wishlist_items where event_id = '30000000-0000-4000-8000-000000000001' returning event_id)
  select is((select count(*)::int from removed), 1, 'Fans remove their own saved events');
reset role;

select * from finish();
rollback;
