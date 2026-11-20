-- The shared sample login shown on /login (apps/web/src/features/auth/
-- demo-account.ts). Run in the hosted SQL Editor AFTER the migrations
-- (it needs ticketing_private.demo_accounts). Safe to re-run: an existing
-- account is kept as it is and only (re)registered as a demo account.
--
-- The email and password are public on purpose: the sign-in page prints them.
-- Keep it a CUSTOMER. Never promote it or add it to an organizer.
-- If you change them here, change demo-account.ts to match, and see the note
-- at the bottom about changing the password of an existing account.
do $$
declare
  demo_email    text := 'guest@ticketing.example';
  demo_password text := 'Guest-Pass-2026!';
  demo_name     text := 'Guest Reviewer';
  demo_id       uuid;
begin
  select id into demo_id from auth.users where email = demo_email;

  if demo_id is null then
    demo_id := gen_random_uuid();
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at,
      -- Supabase Auth can't read these as NULL, so they must be empty strings.
      confirmation_token, recovery_token, email_change_token_new,
      email_change_token_current, email_change, phone_change,
      phone_change_token, reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000', demo_id, 'authenticated',
      'authenticated', demo_email,
      extensions.crypt(demo_password, extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('name', demo_name),
      now(), now(),
      '', '', '', '', '', '', '', ''
    );
    -- Email sign-in also needs a matching identity row.
    insert into auth.identities (
      id, user_id, provider_id, provider, identity_data,
      last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), demo_id, demo_id::text, 'email',
      jsonb_build_object('sub', demo_id::text, 'email', demo_email,
                         'email_verified', true),
      now(), now(), now()
    );
    raise notice 'Created sample account % (%).', demo_email, demo_id;
  else
    raise notice 'Sample account % already exists (%).', demo_email, demo_id;
  end if;

  -- From here on its login details are locked and it is reset nightly.
  insert into ticketing_private.demo_accounts (user_id, display_name)
  values (demo_id, demo_name)
  on conflict (user_id) do update set display_name = excluded.display_name;
end $$;

-- Check: one row, role CUSTOMER, email_confirmed_at set, protected = true.
select u.email, u.email_confirmed_at, p.name, p.role,
       exists (select 1 from ticketing_private.demo_accounts d where d.user_id = u.id) as protected
from auth.users u
join public.profiles p on p.id = u.id
where u.email = 'guest@ticketing.example';

-- To change the password of the existing account later (the lock ignores
-- changes while it is listed):
--   delete from ticketing_private.demo_accounts where user_id = '<id>';
--   update auth.users set encrypted_password = extensions.crypt('<new>', extensions.gen_salt('bf'))
--     where id = '<id>';
--   then run this file again to re-register it.
