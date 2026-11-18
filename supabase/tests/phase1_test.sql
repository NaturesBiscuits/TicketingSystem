begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- Transaction-scoped users have no credentials and are rolled back at the end.
insert into auth.users (id, aud, role, raw_user_meta_data) values
  ('40000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', '{"name":"Test Editor"}'),
  ('40000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', '{"name":"Test Viewer"}'),
  ('40000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', '{"name":"Test Customer","role":"ADMIN"}'),
  ('40000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', '{"name":"Other Owner"}');
update public.profiles set role = 'ORGANIZER'
where id in ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000004');
insert into public.organizer_members (organizer_id, user_id, role) values
  ('10000000-0000-4000-8000-000000000010', '40000000-0000-4000-8000-000000000001', 'EDITOR'),
  ('10000000-0000-4000-8000-000000000010', '40000000-0000-4000-8000-000000000002', 'VIEWER');
insert into public.organizers (id, name, slug, owner_user_id) values
  ('50000000-0000-4000-8000-000000000001', 'Other Organizer', 'test-other-organizer', '40000000-0000-4000-8000-000000000004');
insert into public.organizer_members (organizer_id, user_id, role) values
  ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000004', 'OWNER');
insert into public.venues (id, organizer_id, name, slug, address, city, capacity) values
  ('50000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', 'Private Venue', 'private-venue', 'Test Street', 'Test City', 2);
insert into public.venue_sections (id, venue_id, name, section_code) values
  ('50000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000002', 'Test Section', 'TEST');
insert into public.seats (id, section_id, venue_id, row_label, seat_number) values
  ('50000000-0000-4000-8000-000000000004', '50000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000002', 'A', '1');
insert into public.events (id, organizer_id, venue_id, title, slug, category, starts_at, ends_at) values
  ('50000000-0000-4000-8000-000000000005', '50000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', 'Private Event', 'private-event', 'Music', now() + interval '1 day', now() + interval '2 days');
insert into public.price_tiers (id, event_id, venue_id, section_id, name, price_minor) values
  ('50000000-0000-4000-8000-000000000006', '50000000-0000-4000-8000-000000000005', '50000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000003', 'Regular', 10000);
insert into public.event_seats (event_id, seat_id, venue_id, price_tier_id) values
  ('50000000-0000-4000-8000-000000000005', '50000000-0000-4000-8000-000000000004', '50000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000006');
set constraints all immediate;

select is((select count(*)::int from public.seats where venue_id::text like '20000000-%'), 768, 'Seed contains 768 physical seats');
select is((select count(*)::int from public.events where status = 'PUBLISHED' and not is_sandbox), 3, 'Seed contains three published events');
select is((select count(*)::int from public.event_seats where is_blocked), 24, 'Unavailable demo seats are blocked configuration, not fake sales');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('profiles','organizers','organizer_members','venues','venue_sections','seats','events','price_tiers','event_seats') and c.relrowsecurity), 9, 'All nine tables enable RLS');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'ticketing_private' and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'], false)), 0, 'Private SECURITY DEFINER functions have empty search paths');

-- Anonymous users see published data, with no profiles, membership or private inventory.
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select is((select count(*)::int from public.events where not is_sandbox), 3, 'Anonymous discovery contains only published events');
select is((select count(*)::int from public.venues where not is_sandbox), 2, 'Anonymous venue lookup hides private venues');
select is((select count(*)::int from public.venue_sections where venue_id not in (select id from public.venues where is_sandbox)), 6, 'Anonymous sections belong to published venues');
select is((select count(*)::int from public.seats where venue_id not in (select id from public.venues where is_sandbox)), 768, 'Anonymous physical seats exclude private layouts');
select is((select count(*)::int from public.price_tiers where event_id not in (select id from public.events where is_sandbox)), 9, 'Anonymous pricing excludes drafts');
select is((select count(*)::int from public.seat_availability where event_id not in (select id from public.events where is_sandbox)), 1152, 'Availability view enforces caller RLS');
select throws_ok('select * from public.profiles', '42501', null, 'Anonymous users cannot read profiles');
select throws_ok('select * from public.organizers', '42501', null, 'Anonymous users cannot read organizer owner IDs');
select throws_ok('select * from public.organizer_members', '42501', null, 'Anonymous users cannot read memberships');
select throws_ok('select created_at from public.event_seats', '42501', null, 'Inventory access is an explicit column allowlist');
select throws_ok($$select public.create_organizer('Bad Org', 'bad-org')$$, '42501', null, 'Anonymous organizer creation is denied');
select throws_ok($$update public.events set description = 'Attack'$$, '42501', null, 'Anonymous event changes are denied');
select throws_ok($$insert into public.event_seats (event_id, seat_id, venue_id, price_tier_id) values (gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid())$$, '42501', null, 'Anonymous inventory writes are denied');
reset role;

-- A customer cannot promote themselves, create organizations or access drafts.
set local role authenticated;
select set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-000000000003', true);
select is((select role from public.profiles), 'CUSTOMER', 'User metadata cannot grant ADMIN');
select is((select count(*)::int from public.profiles), 1, 'Customers read only their own profile');
select lives_ok($$update public.profiles set name = 'Renamed Customer' where id = auth.uid()$$, 'Customer may update their own name');
select throws_ok($$update public.profiles set role = 'ADMIN' where id = auth.uid()$$, '42501', null, 'Profile role is not client-writable');
select throws_ok($$select public.create_organizer('Bad Org', 'bad-org')$$, '42501', null, 'Customer cannot self-grant organizer capability');
select throws_ok($$insert into public.organizer_members values ('10000000-0000-4000-8000-000000000010',auth.uid(),'OWNER',now())$$, '42501', null, 'Customer cannot insert their own privileged membership');
select throws_ok($$select public.set_organizer_member('10000000-0000-4000-8000-000000000010',auth.uid(),'EDITOR')$$, '42501', null, 'Customer cannot use membership RPC for escalation');
select is((select count(*)::int from public.organizers), 0, 'Customer cannot read private organizers');
select is((select count(*)::int from public.events where not is_sandbox), 3, 'Customer cannot see drafts');
with changes as (update public.events set description = 'Attack' returning id) select is((select count(*)::int from changes), 0, 'Customer event updates affect no rows');
select throws_ok($$insert into public.venues (organizer_id,name,slug,address,city,capacity) values ('10000000-0000-4000-8000-000000000010','Bad Venue','bad-venue','Street','City',2)$$, '42501', null, 'Customer cannot create venues for an organizer');
select throws_ok($$update public.event_seats set status = 'SOLD'$$, '42501', null, 'Customers cannot mark inventory sold');
reset role;

-- Owners may manage their own members and drafts, but not other tenants.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select is((select count(*)::int from public.events where not is_sandbox), 4, 'Owner reads own draft plus published events');
select is((select count(*)::int from public.organizers), 1, 'Owner reads only their own organization');
select is((select count(*)::int from public.organizer_members), 3, 'Owner reads own membership list');
select lives_ok($$select public.create_organizer('Owner New Org','owner-new-org')$$, 'Trusted organizer creates an org and owner membership atomically');
select lives_ok($$select public.set_organizer_member('10000000-0000-4000-8000-000000000010','40000000-0000-4000-8000-000000000003','VIEWER')$$, 'Owner may invite a viewer');
select throws_ok($$select public.set_organizer_member('10000000-0000-4000-8000-000000000010','40000000-0000-4000-8000-000000000003','OWNER')$$, '42501', null, 'Owner RPC cannot create another owner');
select throws_ok($$select public.set_organizer_member('10000000-0000-4000-8000-000000000010',auth.uid(),'EDITOR')$$, '42501', null, 'Owner cannot demote their owner membership');
select lives_ok($$select public.set_organizer_member('10000000-0000-4000-8000-000000000010','40000000-0000-4000-8000-000000000003',null)$$, 'Owner may remove a viewer');
select lives_ok($$update public.events set description = 'Edited draft' where slug = 'unannounced-demo'$$, 'Owner may edit own draft');
with changes as (update public.events set description = 'Attack' where slug = 'private-event' returning id) select is((select count(*)::int from changes), 0, 'Owner cannot update another organizer draft');
select throws_ok($$update public.events set title = 'Changed published title' where slug = 'after-hours-demo'$$, '23514', null, 'Published event identity is protected');
select throws_ok($$update public.events set status = 'DRAFT' where slug = 'after-hours-demo'$$, '23514', null, 'Unpublishing cannot bypass history protection');
select throws_ok($$update public.events set venue_id = '20000000-0000-4000-8000-000000000001' where slug = 'unannounced-demo'$$, '23514', null, 'Draft with inventory cannot change venues');
select throws_ok($$update public.venues set address = 'Moved' where slug = 'harbor-demo-hall'$$, '23514', null, 'Published venue location is protected');
select throws_ok($$update public.venues set status = 'ARCHIVED' where slug = 'harbor-demo-hall'$$, '23514', null, 'Active published venues cannot be archived');
select throws_ok($$delete from public.events where slug = 'after-hours-demo'$$, '23514', null, 'Published events cannot be deleted');
select throws_ok($$delete from public.seats where id = (select id from public.seats limit 1)$$, '23514', null, 'Referenced layout seats cannot be deleted');
select throws_ok($$insert into public.seats (section_id, venue_id,row_label,seat_number) values ((select id from public.venue_sections limit 1),'20000000-0000-4000-8000-000000000001','Z','1')$$, '23514', null, 'Referenced layout cannot add physical seats');
select throws_ok($$update public.price_tiers set price_minor = 1 where event_id = '30000000-0000-4000-8000-000000000001'$$, '23514', null, 'Published prices cannot change');
select throws_ok($$update public.event_seats set is_blocked = true where event_id = '30000000-0000-4000-8000-000000000001'$$, '23514', null, 'Published inventory configuration cannot change');
select throws_ok($$update public.event_seats set status = 'HELD'$$, '42501', null, 'Organizer cannot fabricate a hold');
reset role;

-- Editors can edit drafts but cannot change membership or unrelated organizer data.
set local role authenticated;
select set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-000000000001', true);
select is((select count(*)::int from public.events where not is_sandbox), 4, 'Editor sees own organization drafts');
select lives_ok($$update public.events set description = 'Editor draft update' where slug = 'unannounced-demo'$$, 'Editor may update own draft');
select lives_ok($$update public.price_tiers set price_minor = 90000 where event_id = '30000000-0000-4000-8000-000000000004'$$, 'Editor may update draft prices');
select throws_ok($$select public.set_organizer_member('10000000-0000-4000-8000-000000000010',auth.uid(),'OWNER')$$, '42501', null, 'Editor cannot escalate membership');
with changes as (update public.organizers set name = 'Editor takeover' returning id) select is((select count(*)::int from changes), 0, 'Editor cannot rename the organization');
with changes as (update public.events set description = 'Attack' where slug = 'private-event' returning id) select is((select count(*)::int from changes), 0, 'Editor cannot edit other organizer events');
reset role;

-- Viewers are read-only, even though they can inspect their organizer drafts.
set local role authenticated;
select set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-000000000002', true);
select is((select count(*)::int from public.events where not is_sandbox), 4, 'Viewer sees own drafts');
select is((select count(*)::int from public.seat_availability where event_id not in (select id from public.events where is_sandbox)), 1536, 'Viewer reads own draft inventory');
with changes as (update public.events set description = 'Viewer edit' returning id) select is((select count(*)::int from changes), 0, 'Viewer cannot edit events');
with changes as (update public.price_tiers set price_minor = 1 returning id) select is((select count(*)::int from changes), 0, 'Viewer cannot edit prices');
with changes as (delete from public.event_seats returning seat_id) select is((select count(*)::int from changes), 0, 'Viewer cannot delete inventory');
select throws_ok($$insert into public.venues (organizer_id,name,slug,address,city,capacity) values ('10000000-0000-4000-8000-000000000010','Viewer Venue','viewer-venue','Street','City',2)$$, '42501', null, 'Viewer cannot create venues');
select throws_ok($$select public.set_organizer_member('10000000-0000-4000-8000-000000000010',auth.uid(),'EDITOR')$$, '42501', null, 'Viewer cannot promote themselves');
reset role;

-- Other organizer owns a private fixture; composite FKs reject cross-tenant references.
set local role authenticated;
select set_config('request.jwt.claim.sub', '40000000-0000-4000-8000-000000000004', true);
select is((select count(*)::int from public.events where not is_sandbox), 4, 'Unrelated organizer sees public events and only their own draft');
select is((select count(*)::int from public.events where slug = 'unannounced-demo'), 0, 'Unrelated organizer cannot see seed draft');
select is((select count(*)::int from public.organizer_members), 1, 'Unrelated organizer cannot read another membership list');
select is((select count(*)::int from public.seat_availability where event_id not in (select id from public.events where is_sandbox)), 1153, 'Unrelated organizer cannot read another draft inventory');
with changes as (update public.events set description = 'Other takeover' where organizer_id = '10000000-0000-4000-8000-000000000010' returning id) select is((select count(*)::int from changes), 0, 'Other organizer cannot edit seed events');
select throws_ok($$insert into public.events (organizer_id,venue_id,title,slug,category,starts_at,ends_at) values ('50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Wrong Venue','wrong-venue','Music',now(),now()+interval '1 day')$$, '23503', null, 'Event venue must belong to its organizer');
select throws_ok($$insert into public.event_seats (event_id,seat_id,venue_id,price_tier_id) values ('50000000-0000-4000-8000-000000000005',(select id from public.seats where venue_id='20000000-0000-4000-8000-000000000001' limit 1),'50000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000006')$$, '23503', null, 'Inventory rejects a physical seat from another venue');
select throws_ok($$update public.event_seats set price_tier_id = (select id from public.price_tiers where event_id = '30000000-0000-4000-8000-000000000001' limit 1) where event_id = '50000000-0000-4000-8000-000000000005'$$, '23503', null, 'Inventory rejects a price tier from another event');
select throws_ok($$insert into public.price_tiers (event_id,venue_id,name,price_minor) values ('50000000-0000-4000-8000-000000000005','50000000-0000-4000-8000-000000000002','Negative',-1)$$, '23514', null, 'Negative prices are rejected');
select throws_ok($$insert into public.price_tiers (event_id,venue_id,name,price_minor) values ('50000000-0000-4000-8000-000000000005','50000000-0000-4000-8000-000000000002','Unsafe Integer',9007199254740992)$$, '23514', null, 'Prices must remain exact in JavaScript');
select throws_ok($$insert into public.price_tiers (event_id,venue_id,name,price_minor) values ('50000000-0000-4000-8000-000000000005','50000000-0000-4000-8000-000000000002','Regular',100)$$, '23505', null, 'Tier names are unique within each event');
select throws_ok($$insert into public.venues (organizer_id,name,slug,address,city,capacity,timezone) values ('50000000-0000-4000-8000-000000000001','Bad Zone','bad-zone','Street','City',2,'Not/AZone')$$, '23514', null, 'Invalid timezones are rejected');
select throws_ok($$insert into public.venues (organizer_id,name,slug,address,city,capacity) values ('50000000-0000-4000-8000-000000000001','Bad Capacity','bad-capacity','Street','City',-1)$$, '23514', null, 'Negative capacity is rejected');
select throws_ok($$insert into public.venues (organizer_id,name,slug,address,city,capacity) values ('50000000-0000-4000-8000-000000000001','Bad Slug','../bad slug','Street','City',1)$$, '23514', null, 'Invalid slugs are rejected');
select throws_ok($$update public.events set ends_at = starts_at where slug = 'private-event'$$, '23514', null, 'Event end must be after its start');
select lives_ok($$insert into public.venues (id,organizer_id,name,slug,address,city,capacity) values ('60000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','Editable Venue','editable-venue','Street','City',2)$$, 'Owner can create their own venue');
select lives_ok($$insert into public.venue_sections (id,venue_id,name,section_code) values ('60000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000001','Main','MAIN')$$, 'Owner can configure own unallocated layout');
select throws_ok($$insert into public.venue_sections (venue_id,name,section_code) values ('60000000-0000-4000-8000-000000000001','Duplicate','MAIN')$$, '23505', null, 'Section codes are unique within each venue');
select lives_ok($$insert into public.seats (section_id,venue_id,row_label,seat_number) values ('60000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000001','A','1')$$, 'Owner can add physical seats before inventory exists');
select throws_ok($$insert into public.seats (section_id,venue_id,row_label,seat_number) values ('60000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000001','A','1')$$, '23505', null, 'Section row and seat labels must be unique');
select lives_ok($$insert into public.seats (section_id,venue_id,row_label,seat_number) values ('60000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000001','A','2')$$, 'Owner can fill configured capacity');
select throws_ok($$insert into public.seats (section_id,venue_id,row_label,seat_number) values ('60000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000001','A','3')$$, '23514', null, 'Seat insertion cannot exceed venue capacity');
select throws_ok($$update public.venues set capacity=1 where id='60000000-0000-4000-8000-000000000001'$$, '23514', null, 'Capacity cannot shrink below physical seat count');
select lives_ok($$update public.venues set capacity=3 where id='60000000-0000-4000-8000-000000000001'$$, 'Capacity may grow before publication');
select throws_ok($$insert into public.seats (section_id,venue_id,row_label,seat_number) values ('50000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000001','B','1')$$, '23503', null, 'A physical seat cannot reference a section from a different venue');
select throws_ok($$insert into public.event_seats (event_id,seat_id,venue_id,price_tier_id) values ('50000000-0000-4000-8000-000000000005','50000000-0000-4000-8000-000000000004','50000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000006')$$, '23505', null, 'The same event seat cannot be inserted twice');
select throws_ok($$insert into public.price_tiers (event_id,venue_id,section_id,name,price_minor) values ('50000000-0000-4000-8000-000000000005','50000000-0000-4000-8000-000000000002',(select id from public.venue_sections where venue_id='20000000-0000-4000-8000-000000000001' limit 1),'Foreign section',10000)$$, '23503', null, 'Section pricing cannot reference a section from another venue');
reset role;

-- Constraint tests as migration owner: these protections are not just RLS.
select throws_ok($$insert into public.seats (section_id,venue_id,row_label,seat_number) values ('50000000-0000-4000-8000-000000000003','50000000-0000-4000-8000-000000000002','A','1')$$, '23514', null, 'Inventory freezes physical layout even before publication');
select throws_ok($$update public.event_seats set status = 'SOLD' where event_id = '50000000-0000-4000-8000-000000000005'$$, '23514', null, 'A seat cannot be SOLD without a reservation, even through privileged SQL');
select throws_ok($$update public.organizer_members set role = 'EDITOR' where organizer_id = '50000000-0000-4000-8000-000000000001' and role = 'OWNER'$$, '23514', null, 'Owner and OWNER membership must match at the database level');

select * from finish();
rollback;
