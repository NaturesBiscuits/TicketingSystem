# Database: foundation (Phase 1) and booking engine (Phases 2-4)

Phase 1 adds the PostgreSQL schema and its tests. Phases 2-4 (see [the booking engine](#phases-2-4-the-booking-engine)) add holds, simulated payments, tickets, a waiting room and live seat updates. The frontend uses them when `NEXT_PUBLIC_DATA_SOURCE=supabase`; otherwise it keeps its browser-only mocks. Authentication always uses the configured Supabase project. No hosted changes have been applied by this work.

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

The default local email is `organizer@ticketing.local`; set `LOCAL_ORGANIZER_EMAIL` to choose another. The script creates/updates that local Auth user, confirms it for testing, promotes its profile, and transfers the fixture organization in a database transaction. It reads temporary local keys from CLI stdout without writing or printing them, and refuses non-loopback API URLs. No fixed password or privileged key appears in seed files. With `NEXT_PUBLIC_DATA_SOURCE=supabase`, this account manages the demo organization in the organizer screens.

## Password policy

Local Auth enforces `minimum_password_length = 8` and `password_requirements = "lower_upper_letters_digits_symbols"`. Email confirmation remains enabled with an eight-digit code, 600-second expiry, and 60-second resend interval. `test-local-password-policy.mjs` bypasses the frontend and checks the Auth API's `weak_password` rejection for each missing requirement. It makes five invalid requests and creates no accounts.

For the **hosted project**, first inspect Authentication settings. Under **Authentication → Sign In / Providers → Email**, set minimum password length to **8** and required characters to **lowercase, uppercase, digits, and symbols**. Dashboard labels can vary; password requirements may appear under password security settings. Keep leaked-password protection off for this no-spend project. Confirm email, OTP length/expiry, templates, and rate limits are separate settings; local config does not upload them. The reset-password form currently displays minimum-length guidance; Supabase must enforce the complete policy for both signup and updates.

Use an isolated development project for a direct hosted Auth policy check, never secrets in browser code. Hosted settings and server-side password behavior have **not** been verified or changed during this phase. Local rejection tests are not evidence about hosted configuration.

## Phases 2-4: the booking engine

Five more migrations turn the schema into a working box office. Every multi-row operation is a single database function, so it either fully happens or not at all.

| Migration                                       | Adds                                                                                                                                                                                                 |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261118090000_organizer_write_rpcs.sql`       | `save_venue` (venue + sections + seats) and `save_event` (event + price tiers + per-seat inventory), automatic organizer workspace, waiting-room settings on events, `fail()` for stable error codes |
| `20261118090100_waiting_room.sql`               | The lobby: `waiting_room_entries`, `join_waiting_room`, `waiting_room_status`, `leave_waiting_room`, capacity-based FIFO admission                                                                   |
| `20261118090200_reservations_holds.sql`         | `reservations`, `reservation_items`, hold columns on `event_seats`, `reserve_seats`, `cancel_reservation`, `get_event_seat_map`                                                                      |
| `20261118090300_payments_orders_tickets.sql`    | `payments`, `orders`, `tickets`, `start_payment` (fans), `complete_payment` (server-only webhook)                                                                                                    |
| `20261118090400_realtime_cleanup_analytics.sql` | Seat-change broadcasts, a cleanup job every minute (`pg_cron`), `organizer_analytics`                                                                                                                |
| `20261118100000_wishlists.sql`                  | `wishlist_items`: fans save events. Private per fan (RLS); the owner always comes from the session; only visible events can be saved                                                                 |
| `20261118110000_ticket_check_in.sql`            | Door check-in: `get_ticket_pass` (owner-only QR payload), `check_in_ticket` (staff), `event_check_in_summary`, the `ticket_scans` log                                                                |
| `20261118110100_concurrency_lab.sql`            | The Concurrency Lab: sandbox flags, a one-run-at-a-time lease, bot impersonation limited to the sandbox, `lab_verify` self-audit, public `lab_overview`                                              |
| `20261121090000_demo_accounts.sql`              | Shared demo accounts: `demo_accounts`, a lock on their login details, and `reset_demo_accounts` run nightly by `pg_cron`                                                                             |
| `20261122090000_lab_trace_limits.sql`           | Lab: traced calls and `lab_snapshot` for the read-only database terminal, and run budgets per visitor and site-wide (`lab_begin_visitor`, `lab_visits`)                                              |
| `20261123090000_lab_groups.sql`                 | Lab: the group seating race (`groups`): accepted by `lab_begin`, audited by `lab_finish` (at least one group seated, no seat in two holds, no half-held group)                                       |

### How a seat is sold exactly once

1. **Hold (10 minutes).** `reserve_seats` locks the requested seat rows in `seat_id` order (so overlapping requests can't deadlock) and claims them with one conditional `UPDATE ... WHERE status is free`. If fewer rows match than were requested, it raises an error and the whole transaction rolls back, including the reservation row. Locks last milliseconds and are never held while someone browses. A second fan doesn't wait in line: they get `SEAT_UNAVAILABLE` immediately after the first commit.
2. **Pay without the lock.** `start_payment` creates a `PENDING` payment for the amount in the hold snapshot. Its idempotency key means a retry returns the same payment, never a second one.
3. **Confirm.** The simulated gateway (`apps/web/src/app/api/payments/charge/route.ts`) calls `complete_payment` with the server-only secret key. In one transaction it marks the held seats `SOLD`, creates the order and one ticket per seat, and confirms the reservation. A replayed webhook returns the existing order.
4. **Last line of defense.** `unique(event_id, seat_id)` on `tickets`, `unique(reservation_id)` and `unique(payment_id)` on `orders`, plus a `CHECK` that makes impossible seat states (held with no owner, sold with no reservation, blocked but booked) unrepresentable.
5. **Ghost seats can't happen.** If the server dies mid-way, nothing commits. A hold whose deadline has passed reads as available everywhere immediately, even before the cleanup job runs. A payment that completes after its hold lapsed is recorded as `REFUNDED` and sells nothing.

Phase 1's configuration trigger used to lock the venue row on **every** inventory update. That would have queued every booking at a venue behind every other one, so it now fires only for configuration columns.

### Waiting room

Organizers can turn on a lobby per event: N fans shop at once (`waiting_room_capacity`), each for `waiting_room_window_minutes`. Admission is FIFO, under a per-event advisory lock so a free slot can't be given out twice. **`reserve_seats` refuses fans who weren't admitted**, so skipping the lobby page doesn't skip the queue. Buying tickets or leaving frees a slot early. The seed turns this on for _City Sessions Demo_ (2 shoppers, 1 minute each, 4 fictional fans already in line), so a local account sees the line move within about 2 minutes.

### Live seat map

After any statement that changes booking state, a statement-level trigger broadcasts `{seatId, status}` on the public Realtime topic `event:<id>:seats`, one message per statement. Fan IDs, reservation IDs and prices are never included. Browsers apply the patch instantly, then refetch the snapshot. They also refetch on every reconnect and every 15 seconds, so a lost message can't leave a map wrong. A broadcast failure never rolls back a booking.

### Door check-in

A pass is `TKT1.<ticket id>.<check_in_secret>`. The secret is 128 random bits, never granted as a column, and returned only to the ticket's owner by `get_ticket_pass`. Redeeming is one conditional `UPDATE ... SET status = 'USED' WHERE status = 'VALID'` that also checks the secret and the event: the same pattern as seat holds. Two gates scanning one pass at the same instant: the first commits, the second re-checks, matches nothing and is told `ALREADY_USED` with the gate and time of the first scan. A wrong secret and an unknown ticket give the same `INVALID` answer. Only members of the event's organizer can scan, and every scan is logged in `ticket_scans`.

### Concurrency Lab

`/lab` lets any visitor run a race against this database. The server route sends N requests at once (each its own HTTP call and transaction), each acting as one of 100 credential-less lab bots via `lab_act_as`, through the real `reserve_seats`, `start_payment`, `complete_payment` and check-in code. Then `lab_finish` audits the sandbox (seats in two holds, half-held groups, extra orders, duplicate tickets, double admissions) and records the run on a public scoreboard.

- Bots can act only on the sandbox event (`events.is_sandbox`, hidden from the catalogue); `lab_reset` refuses any other event.
- One run at a time: `lab_begin` takes a lease row `FOR UPDATE`, rejects overlapping runs with `LAB_BUSY` and enforces a 3-second cool-down. A crashed run's lease expires after 30 seconds.
- Run budgets, so the free-tier database can't be kept busy all day: the route starts runs through `lab_begin_visitor`, which allows 3 runs per visitor per 10 minutes and 60 runs per hour site-wide, and answers `LAB_LIMIT` with the seconds to wait. A visitor is an HMAC of their IP address made by the server route; the address is never stored, and visits older than a day are deleted. Refused runs don't count.
- The group seating race (`/lab/groups`, scenario `groups`) runs up to three rounds through `lab_reserve_traced`: a random crowd of parties of 1 to 4 asks for overlapping seats at once, then every refused bot gets the seat planner's options (the booking pop-up's code, run by the server route on the seat map from `lab_snapshot`) and races again with the best match. Each group is held whole or not at all, and `lab_finish` audits the result. It shares the run budget with the other races.
- The database terminal on `/lab` is read-only. The racing requests go through `lab_reserve_traced`, `lab_webhook_traced` and `lab_scan_traced`, which run the same call in a savepoint and return what Postgres saw: backend pid, transaction id, the database clock, and the error it raised. `lab_snapshot` returns the sandbox rows before `lab_finish` audits them.
- Every acting `lab_*` function is `service_role` only; browsers can read `lab_overview` and nothing else.
- The sandbox (organizer, 50-seat venue, event, bots) is data in `lab-catalog.sql`: seeded locally, loaded on hosted with `db query --remote --file supabase/lab-catalog.sql`. It has no emails, passwords or real fans, and running it twice changes nothing.
- Lease updates carry an explicit `WHERE`: Supabase's API connections load `pg_safeupdate`, which rejects bare `UPDATE`s (pgTAP runs as `postgres` and would not notice).

### Shared demo account

`/login` prints a sample login so reviewers can try the app without registering. Because everyone shares it, it is listed in `ticketing_private.demo_accounts` and gets two protections:

- **Locked login details.** A `BEFORE UPDATE` trigger on `auth.users` keeps the password, email and phone of a listed account unchanged. The Auth API still answers 200 when a visitor tries, but nothing changes, so the login on the page keeps working. To change the password yourself, remove the account from `demo_accounts` first (see the end of `demo-account.sql`).
- **Nightly reset.** `reset_demo_accounts()` runs at 03:00 Asia/Manila (19:00 UTC) via `pg_cron`. It deletes that account's tickets, orders, payments, holds, saved events, queue places and MFA factors, frees its seats in one statement (one live-map broadcast per event) and restores its display name. Other users are never touched. Run it by hand from the SQL Editor with `select ticketing_private.reset_demo_accounts();`; it returns what it removed.

The account itself is data in `demo-account.sql` (hosted only; run it after the migrations). It is a confirmed Customer, and running the file twice changes nothing.

### Deliberately not built: multi-region writes

A second region that also sells seats would, during a network partition, let both sides sell the same seat (split-brain). Real ticketing systems keep **one writer per event's inventory**. Other regions can serve read-only copies (event pages, cached seat maps), but every hold and confirmation goes to the primary. To scale out later, partition the writer per event rather than replicating writes. This project keeps a single primary on purpose.

### Tests

- `tests/booking_test.sql` (pgTAP): permissions per role, all-or-nothing holds, expiry and reclaim, idempotent payments and webhooks, refunds after expiry, one ticket per seat, queue enforcement and capacity, organizer RPCs, broadcasts, and the cron schedule.
- `tests/check_in_test.sql`: pass ownership, staff-only scanning, admit once then `ALREADY_USED`, forged and wrong-event passes, the scan log and summary.
- `tests/demo_account_test.sql`: the demo account's password, email and phone can't change while other users' can, only the owner can reset it, the reset removes only that account's activity (another fan's ticket survives), a second reset changes nothing, and the nightly schedule.
- `tests/lab_test.sql`: browsers can't drive the lab, the lease and cool-down, bots limited to the sandbox, reset between runs, and the self-audit for each scenario.
- `tests/lab_groups_test.sql`: only the server can start a group race, a party overlapping a held group gets nothing (no half group), the refused bots can then hold their suggested seats, the snapshot shows who holds what, the audit passes, an empty race does not, and group races use the visitor budget.
- `tests/lab_trace_test.sql`: the traced calls report pid, xid and timings and return refusals as data while still rolling them back, webhooks can't reach non-sandbox payments, the snapshot, and the run budgets (3 per visitor, 60 site-wide, refused runs not counted, old visits pruned, raw IPs rejected).
- `scripts/concurrency-test.mjs` (local only) runs real concurrency over HTTP:
  - 50 fans on 1 seat: exactly 1 winner;
  - overlapping 2-seat requests: no double holds, no partial holds;
  - 10 simultaneous webhooks: exactly 1 order;
  - 10 scanners at 2 gates on one ticket: exactly 1 admission.
- `.github/workflows/ci.yml` starts the local stack in GitHub Actions and runs the lint, every pgTAP file and the race script with 200 fans on each push.

```sh
pnpm dlx supabase@3.1.0 db reset --local --yes   # disposable local DB only
pnpm dlx supabase@3.1.0 test db
node scripts/concurrency-test.mjs                # RACE_FANS=200 for more
```

Run the app against local Supabase with `NEXT_PUBLIC_DATA_SOURCE=supabase` and the local publishable key in `apps/web/.env.local`. Put the local **secret** key in `SUPABASE_SECRET_KEY` (server-only, no `NEXT_PUBLIC_` prefix) so the simulated gateway can confirm payments.

## Hosted project status (inspected 2026-11-18, read-only)

The hosted project runs PostgreSQL 17.11, has no migration history, and has only `public.profiles`. That table has one extra `email` column, two own-row policies, and a name-only column grant. Three hosted triggers exist:

- `ticketing_auth_user_created`: the legacy signup trigger;
- `ticketing_auth_email_changed` and `ticketing_profile_email_from_auth`: email sync.

The baseline migration now drops the legacy signup trigger, which would conflict with this baseline's trigger and validation, and keeps the email-sync triggers and the `email` column. `pgcrypto` and `pg_stat_statements` are installed, and `pg_cron` is available.

The hosted project has the first 11 migrations and the demo catalogue (see `verification.md`). To deploy new migrations, only after the local test suite passes:

1. `pnpm dlx supabase@3.1.0 login`, then `pnpm dlx supabase@3.1.0 link --project-ref <your-ref>`.
2. `pnpm dlx supabase@3.1.0 db push --dry-run` and review the list, then run `db push`.
3. Don't push `seed.sql` to the hosted project; it contains local-only fixture fans. For a catalogue to show, load `demo-catalog.sql` instead: `pnpm dlx supabase@3.1.0 db query --remote --file supabase/demo-catalog.sql`. It adds the app's 3 fictional venues and 12 upcoming events, with _After Hours_ using the waiting room (2 shoppers, 10 minutes each). It is owned by a "Demo Box Office" organizer that can't sign in, creates no fans, tickets or credentials, and running it twice changes nothing. You can also create your own events through the organizer screens. For the Concurrency Lab, also load `lab-catalog.sql` the same way. For the sample login on `/login`, run `demo-account.sql` in the SQL Editor (after the demo accounts migration).
4. Set `NEXT_PUBLIC_DATA_SOURCE=supabase` and the hosted `SUPABASE_SECRET_KEY` (server-only) in the deployment environment.

Never share a service-role key, database password, or access token in chat.

## Verification

See `verification.md`. Everything has been verified locally: 249 pgTAP assertions across 5 files, a clean lint, and the concurrency script. With 200 fans racing for one seat, exactly 1 gets it; 10 simultaneous payment webhooks produce exactly 1 order; 10 scanners on one ticket admit exactly once.

References: [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [database functions](https://supabase.com/docs/guides/database/functions), [Realtime broadcast from the database](https://supabase.com/docs/guides/realtime/broadcast), [pg_cron](https://supabase.com/docs/guides/database/extensions/pg_cron), [CLI configuration](https://supabase.com/docs/guides/local-development/cli/config), [database tests](https://supabase.com/docs/guides/database/testing).
