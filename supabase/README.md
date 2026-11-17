# Phase 1: database foundation

This phase adds a real PostgreSQL schema and tests. It does not switch the frontend off its event, venue, or booking mocks. Authentication still uses the configured Supabase project. No hosted changes have been applied by this work.

## Repository inspection and compatibility decisions

- Next.js 16 App Router, React 19, TypeScript, React Query, Zustand, and existing service interfaces are retained. No new application framework or runtime dependency is required.
- `src/lib/supabase` already supplies browser and route clients; the Next proxy refreshes sessions. Auth uses a publishable key. No service key belongs in frontend environment variables.
- Login and profile editing require `profiles.id`, `name`, `role`, and `created_at`. The baseline retains those columns, adds `avatar_url`/`updated_at`, and backfills missing profiles as Customers. Renaming `name` to `display_name` would break working Auth, so it is deliberately not done.
- The repository previously contained email templates but **no migrations**. Hosted tables, grants, policies, and signup triggers have not been inspected. `profiles` is required by the existing app; that is not proof of the hosted schema's contents.
- `EventsService`, `VenuesService`, `SeatsService`, service error codes, query hooks, organizer forms, and the seat map can be reused in Phase 2. Preserve the current facade until the replacement adapters have passed integration tests.
- Organizer UI currently gates on `profiles.role`. Phase 2 must also load membership and an active organizer workspace: an invited EDITOR/VIEWER need not have a globally privileged profile. Profile roles never substitute for per-organizer database authorization.
- Domain interfaces currently use string mock IDs, two event statuses, rectangular sections, and numeric seat labels. The database uses UUIDs, four event statuses, flexible seat labels/coordinates, and normalized price tiers. Phase 2 needs explicit mappers and form handling for these differences, not Supabase row shapes spread through React.
- Slugs are validated and unique (event slugs globally; venue slugs per organizer). Phase 2 should generate candidate slugs and handle unique-conflict retries. A preflight availability check alone is insufficient.

## Files

The CLI generated these migration timestamps; apply them in order:

1. `migrations/20261117060927_profiles_baseline.sql`: profiles, signup/backfill, safe profile grants.
2. `migrations/20261117060929_organizers_membership.sql`: organizers, owner/editor/viewer membership, owner consistency, organization creation and membership-management RPCs.
3. `migrations/20261117060931_venues_seating.sql`: venues, sections, physical seats, timezone/capacity validation.
4. `migrations/20261117060933_events_pricing_inventory.sql`: events, tiers, inventory, publication and history guards.
5. `migrations/20261117060935_access_policies_indexes.sql`: RLS, explicit grants, private policy helpers, availability view, query/FK indexes.

`config.toml` configures local Auth and disables unused services. `seed.sql` supplies local fixtures. `tests/phase1_test.sql` tests permissions and integrity under real database roles. `benchmarks/phase1.sql` contains representative EXPLAIN queries. `inspect-hosted.sql` is a read-only deployment preflight. `apps/web/src/types/database.ts` is CLI-generated from the migrated local database. Scripts under `scripts/` provision a local organizer and verify local Auth password rejection.

## Tables and integrity

| Table               | Key protections                                                                                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`          | Auth UUID FK; self-read; only name/avatar writable by the client; signup always creates CUSTOMER                                                                 |
| `organizers`        | Unique validated slug; owner Auth FK; exactly one matching OWNER membership                                                                                      |
| `organizer_members` | Composite PK `(organizer_id, user_id)`; one OWNER; no direct client writes                                                                                       |
| `venues`            | Organizer FK; unique organizer/slug; nonnegative capacity; valid timezone; ACTIVE/ARCHIVED                                                                       |
| `venue_sections`    | Venue FK; unique venue/section code; optional JSON object layout                                                                                                 |
| `seats`             | Composite section/venue FK; unique section/row/seat; numeric positions; accessibility flag                                                                       |
| `events`            | Same-organizer venue FK; unique slug; actual timestamptz start/end; end after start; currency code; durable first-publication timestamp                          |
| `price_tiers`       | Composite event/venue and section/venue FKs; unique event/name and optional section default; nonnegative BIGINT centavos within JavaScript's exact integer range |
| `event_seats`       | Composite PK event/seat; same-venue physical seat; same-event tier; client cannot set booking state                                                              |

All timestamps are `TIMESTAMPTZ`; stored instants are independent of display timezone. The venue stores an IANA timezone for presentation. Currency amounts use integer minor units. A physical seat can appear in many different events, with independent prices and availability.

Once inventory or publication references a layout, structural edits are rejected. Published event identity, schedule, currency, pricing, and inventory are frozen. Published venues retain their name/address/timezone/capacity, and published events are cancelled/completed rather than deleted. Create a new venue configuration when a different layout is needed. Foreign keys use RESTRICT to preserve referenced history.

Phase 1 deliberately accepts only `AVAILABLE` inventory. `is_blocked` excludes configuration seats without pretending an order or hold exists. Phase 3 must replace `event_seats_phase1_no_bookings` with reservation FKs, expiration/state constraints, and atomic reservation functions. Reservation IDs and expiry columns are deferred until their referenced table exists. There are no reservation, checkout, order, ticket, payment, audit, or realtime RPCs in this phase.

## Permissions

| Caller              | Read                                                                                | Write                                                                                          |
| ------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Anonymous           | Published events and their venues, sections, seats, tiers, safe availability fields | None                                                                                           |
| Customer            | Same public data plus own profile                                                   | Own name/avatar only                                                                           |
| Organizer VIEWER    | Public data plus own organization's drafts, configuration, membership list          | None beyond own profile                                                                        |
| Organizer EDITOR    | Same member reads                                                                   | Own venue/layout and draft event/pricing/inventory configuration, subject to history guards    |
| Organizer OWNER     | Same member reads                                                                   | Editor operations; organization details; add/change/remove EDITOR/VIEWER through the owner RPC |
| Unrelated organizer | Public data and their own organization's data                                       | Their own organization only                                                                    |

`create_organizer(name, slug, description)` requires an authenticated profile previously promoted by a trusted administrator to ORGANIZER/ADMIN. It creates the organization and caller's OWNER membership atomically. It never trusts `user_metadata.role`. `set_organizer_member` accepts EDITOR, VIEWER, or NULL for removal, and cannot change the owner. Ownership transfer is not exposed. ADMIN does not bypass tenant RLS automatically.

RLS is enabled on all nine tables. SQL grants restrict writable columns as well as rows. `ticketing_private` is excluded from the Data API; its narrowly granted SECURITY DEFINER helpers have an empty search path and fully qualified references. Public RPC EXECUTE is revoked from PUBLIC/anonymous. Authenticated users can execute only the intended membership/creation entry points. Trigger functions are not client-callable.

`seat_availability` is a `security_invoker` view with only event ID, seat ID, tier ID, status, and blocked flag. Base inventory reads also use a column allowlist. Future hold ownership, reservation IDs, and order details must remain outside this public projection. No realtime publication is enabled.

Indexes cover published discovery by start/ID, organizer event listing, membership by user, event seats by event/status, and FK lookup paths. PK/UNIQUE indexes already cover venue/section, section/row/seat, organizer/slug, and event/seat. No Redis is introduced.

## Run locally

Install/start Docker Desktop, then run from the repository root. These commands use the free CLI and local containers, not the hosted project. On Windows, use `pnpm.cmd` if PowerShell blocks `pnpm` scripts. CLI 3.1.0 was used for this phase.

```sh
pnpm dlx supabase@3.1.0 start
pnpm dlx supabase@3.1.0 test db
pnpm dlx supabase@3.1.0 db lint --level warning
node scripts/test-local-password-policy.mjs
pnpm typecheck
pnpm test
```

For a **disposable local database only**, rebuild migrations and seed from scratch with:

```sh
pnpm dlx supabase@3.1.0 db reset --local --yes
```

This deletes local database records. Do not use a remote database URL or `--linked`, and never reset the hosted database. Tests run in a rolled-back transaction and expect a fresh seed before organizer provisioning.

Local endpoints: API `http://127.0.0.1:54321`, Studio `http://127.0.0.1:54323`, and captured email `http://127.0.0.1:54324`. Emails stay local; no external SMTP provider is required. Keep your existing hosted `.env.local` unless you explicitly choose to test the frontend against local Supabase. If switching, use only the CLI's **PUBLISHABLE_KEY** and local API URL in frontend variables. Never copy the local secret/service-role/JWT secret into browser configuration or Git.

Regenerate types after schema changes, then format the generated file:

```powershell
pnpm.cmd dlx supabase@3.1.0 gen types typescript --schema public |
  Set-Content -Encoding utf8 apps/web/src/types/database.ts
pnpm.cmd exec prettier --write apps/web/src/types/database.ts
```

Repeat seed without reset (a no-op if the demo organization already exists):

```powershell
Get-Content -Raw -Encoding UTF8 supabase/seed.sql |
  docker exec -i supabase_db_TicketingSystem psql -U postgres -d postgres -v ON_ERROR_STOP=1
```

The seed creates a credential-free, non-login fixture owner, two fictional venues, six sections, 768 physical seats, four inventories of 384 seats each, three published events, one draft, and 24 blocked event-seat rows. It is a single transaction and does not repair manually deleted fixture rows; reset the disposable local database to restore them.

To create a sign-in-capable **local** organizer, choose a password at runtime:

```powershell
$localPassword = Read-Host 'Choose a strong local organizer password' -AsSecureString
$env:LOCAL_ORGANIZER_PASSWORD = [System.Net.NetworkCredential]::new('', $localPassword).Password
try { node scripts/provision-local-organizer.mjs }
finally { Remove-Item Env:LOCAL_ORGANIZER_PASSWORD }
```

The default local email is `organizer@ticketing.local`; set `LOCAL_ORGANIZER_EMAIL` to choose another. The script creates/updates that local Auth user, confirms it for testing, promotes its profile, and transfers the fixture organization in a database transaction. It reads temporary local keys from CLI stdout without writing or printing them, and refuses non-loopback API URLs. No fixed password or privileged key appears in seed files. Organizer screens continue to display mocks until Phase 2.

## Password policy

Local Auth enforces `minimum_password_length = 8` and `password_requirements = "lower_upper_letters_digits_symbols"`. Email confirmation remains enabled with an eight-digit code, 600-second expiry, and 60-second resend interval. `test-local-password-policy.mjs` bypasses the frontend and checks the Auth API's `weak_password` rejection for each missing requirement. It makes five invalid requests and creates no accounts.

For the **hosted project**, first inspect Authentication settings. Under **Authentication → Sign In / Providers → Email**, set minimum password length to **8** and required characters to **lowercase, uppercase, digits, and symbols**. Dashboard labels can vary; password requirements may appear under password security settings. Keep leaked-password protection off for this no-spend project. Confirm email, OTP length/expiry, templates, and rate limits are separate settings; local config does not upload them. The reset-password form currently displays minimum-length guidance; Supabase must enforce the complete policy for both signup and updates.

Use an isolated development project for a direct hosted Auth policy check, never secrets in browser code. Hosted settings and server-side password behavior have **not** been verified or changed during this phase. Local rejection tests are not evidence about hosted configuration.

## What to do in hosted Supabase now

Run **only** `supabase/inspect-hosted.sql` in the hosted SQL Editor and share the schema/policy/trigger/index results. Also report the current password and email-confirmation settings. These are configuration results, not keys, passwords, or user records. This is enough to reconcile the earlier SQL with this baseline.

Do not paste all migrations into the existing project yet. The baseline intentionally replaces profile policies/grants and adds a signup trigger; an existing trigger may already write profiles and would conflict with a second one. Existing table types, triggers, grants, policies, and migration history must be reconciled first. A fresh-local migration success does not establish compatibility with unknown hosted SQL. Match the configured Postgres major version to the hosted result before a deployment rehearsal.

After reconciliation, rehearse against an isolated copy, apply only reviewed migrations using the CLI migration workflow, and repeat RLS tests. Do not upload local seed accounts or seed data to the hosted project by default. Never share a service-role key, database password, or access token in chat.

## Verification and next step

See `verification.md` for measured test results and query plans. No remote migration, production reset, paid feature, real email provider, or payment integration was performed. The next step is hosted-schema reconciliation, then Phase 2 Supabase adapters and organizer membership-aware UI. Reservation RPCs and checkout remain deferred until those foundations are verified.

References: [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [database functions](https://supabase.com/docs/guides/database/functions), [CLI configuration](https://supabase.com/docs/guides/local-development/cli/config), [database tests](https://supabase.com/docs/guides/database/testing).
