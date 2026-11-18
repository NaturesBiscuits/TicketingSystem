# Phase 1 verification — 2026-11-17

Tests ran against a new **local** Supabase Docker stack using CLI 3.1.0 and PostgreSQL 17. Hosted state was not inspected or changed. No production reset or paid service was used.

| Check                                                         | Result                                               |
| ------------------------------------------------------------- | ---------------------------------------------------- |
| Five timestamped migrations applied to a fresh local database | Passed                                               |
| Rebuild local database from migrations and seed               | Passed                                               |
| Seed run again without reset                                  | Passed; no duplicate fixture data                    |
| pgTAP RLS and integrity suite                                 | **94 assertions passed**                             |
| PostgreSQL function lint at warning level                     | Passed; no issues                                    |
| Direct Auth requests bypassing the frontend                   | **5/5 weak passwords rejected** with `weak_password` |
| Local organizer account provisioning                          | Passed                                               |
| Repeat local organizer provisioning                           | Passed; no duplicate account or membership           |
| Next route type generation and TypeScript                     | Passed                                               |
| Existing Vitest suite                                         | **11 files, 59 tests passed**                        |

The pgTAP suite covers anonymous reads, self-only profiles, ignored metadata privilege claims, owner/editor/viewer permissions, unrelated tenant isolation, protected membership management, direct booking-state write denial, history protection, event/venue and tier/seat consistency, timezones, start/end times, slug validation, capacity, nonnegative/exact-integer pricing, and duplicate section/seat/tier/inventory prevention. Fixtures and role changes are rolled back.

Organizer creation was also tested with `SET CONSTRAINTS ALL IMMEDIATE`. An initial failure in that case was fixed by creating the organizer and its OWNER membership in one SQL statement. Tests then passed on a fresh rebuild.

## Query observations

`benchmarks/phase1.sql` was executed with `EXPLAIN (ANALYZE, BUFFERS)` under the anonymous role, using the small local seed. Published upcoming event discovery used `events_published_start` and returned three rows:

```text
Limit actual time: 0.160..0.165 ms
Index Scan actual time: 0.158..0.162 ms
Buffers: shared hit=2
Planning Time: 1.226 ms
Execution Time: 0.284 ms
```

The safe availability projection returned 384 rows for one published event using
`event_seats_status` via a bitmap scan. Planning took 0.805 ms and execution took
5.893 ms, with 780 shared buffer hits including the RLS helper work. These figures
include the database policy checks, not browser-to-database network time.

These are one local observation, not a latency guarantee, before/after optimization comparison, or high-volume benchmark. The seed has 768 physical seats and 1,536 inventory rows. PostgreSQL may correctly choose sequential scans for tiny tables. No claim of improved production response time is made. Network latency, concurrent clients, and hosted quotas were not measured.

## Phases 2-4 (2026-11-18): verified locally

Run on a fresh **local** stack: Supabase CLI 3.1.0, PostgreSQL 17, Realtime enabled, Docker 29.9.3. Hosted state was not changed.

| Check                                                                                 | Result                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All 10 migrations plus seed applied to a fresh local database                         | Passed                                                                                                                                                                                                         |
| pgTAP: Phase 1 suite plus `tests/booking_test.sql`                                    | **181 assertions passed** (94 Phase 1, 87 booking)                                                                                                                                                             |
| `db lint --level warning`                                                             | Passed; no issues (3 warnings found and fixed first)                                                                                                                                                           |
| `pnpm typecheck`                                                                      | Passed                                                                                                                                                                                                         |
| Vitest (mappers, error codes, test cards, lobby estimate, decline-and-retry checkout) | **15 files, 75 tests passed**                                                                                                                                                                                  |
| `pnpm build` with `NEXT_PUBLIC_DATA_SOURCE=supabase`                                  | Passed                                                                                                                                                                                                         |
| Secret-key code absent from browser bundles (`.next/static` searched)                 | Passed                                                                                                                                                                                                         |
| Hosted deployment                                                                     | Done: all 11 migrations applied and recorded; demo catalogue loaded (12 events, 3 venues, 190 seats, 760 inventory rows); RLS on every table; Supabase security advisor shows only the intentional public RPCs |

Follow-up, same day: added the wishlist migration and `demo-catalog.sql`. Locally:

- pgTAP now reports **191 assertions passed** across 3 files, including `tests/wishlist_test.sql`.
- The lint is clean.
- The catalogue loads 12 published events, 3 venues, 190 seats and 760 inventory rows, and a second run is a no-op.
- Vitest: **18 files, 82 tests passed**.

The first test run found two bugs in the **tests**, not in the migrations: a `numeric` vs `bigint` comparison, and an expected value computed under a role that RLS (correctly) blocks from fans' rows. Both were fixed, and the full suite passed on a fresh rebuild.

### Concurrency: `scripts/concurrency-test.mjs`

These are real concurrent HTTP requests through PostgREST, the same API the browser uses. Each fan is a separate Auth user.

| Scenario                                        | Fans | Winners     | Rejected                 | p50 ms | p95 ms | Result |
| ----------------------------------------------- | ---- | ----------- | ------------------------ | ------ | ------ | ------ |
| Everyone reserves the same seat                 | 50   | **1**       | 49 × `SEAT_UNAVAILABLE`  | 126    | 185    | PASS   |
| 2-seat requests from an overlapping 6-seat pool | 50   | 3           | 47 × `SEAT_UNAVAILABLE`  | 65     | 88     | PASS   |
| Payment webhook delivered 10× at once           | —    | **1 order** | —                        | 34     | 43     | PASS   |
| Everyone reserves the same seat                 | 200  | **1**       | 199 × `SEAT_UNAVAILABLE` | 535    | 826    | PASS   |
| 2-seat requests from an overlapping 6-seat pool | 200  | 3           | 197 × `SEAT_UNAVAILABLE` | 220    | 510    | PASS   |
| Payment webhook delivered 10× at once           | —    | **1 order** | —                        | 31     | 43     | PASS   |

In the overlapping-pairs scenario, 3 winners is the maximum possible (6 seats make at most 3 disjoint pairs). Every winning hold contained both of its seats, and no seat was held twice. Latency at 200 fans is dominated by one laptop running every container, with requests queueing for PostgREST's local connection pool. It is a correctness test, not a production latency benchmark.

## Phase 1 boundaries

- No reservation RPC, reservation expiry engine, checkout, orders, tickets, realtime, or 100-user concurrency test has been implemented in Phase 1 (added in Phases 2-4 above).
- Blocked fixture seats are configuration exclusions, not sales or holds.
- Frontend event/venue/booking adapters are unchanged mocks. Generated database types are ready for Phase 2 and are not yet wired into those adapters.
- Existing browser journeys were not rerun for this SQL-only phase; the 59 existing unit tests and TypeScript check were rerun.
- Hosted profile/signup-trigger compatibility, hosted RLS, and hosted Auth password settings remain unverified. Run the read-only inspection first; do not blindly apply the baseline to an existing project.

## Door check-in, Concurrency Lab and CI (2026-11-18): verified locally

Two more migrations (`20261118110000_ticket_check_in.sql`, `20261118110100_concurrency_lab.sql`) and the lab sandbox (`lab-catalog.sql`, now part of the local seed). Hosted state was not changed.

| Check                                                              | Result                                                                                                                                 |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| All 13 migrations, seed and lab sandbox on a fresh local database  | Passed                                                                                                                                 |
| pgTAP, 5 files (Phase 1, booking, wishlist, check-in, lab)         | **249 assertions passed**. Phase 1 counts now exclude the sandbox rows the lab seed adds                                               |
| `db lint`                                                          | No schema errors                                                                                                                       |
| `pnpm typecheck`, `pnpm format:check`, `pnpm build`                | Passed                                                                                                                                 |
| Vitest                                                             | **25 files, 104 tests passed**                                                                                                         |
| `RACE_FANS=200 node scripts/concurrency-test.mjs`                  | 4/4 PASS: 1 of 200 wins a seat; overlapping pairs never double-held; 10 webhooks give 1 order; 10 scanners at 2 gates give 1 admission |
| Lab route (`/api/lab/run`) called directly against the local stack | See below                                                                                                                              |

| Lab race                     | Requests | Outcome                               | p95 ms | Database audit       |
| ---------------------------- | -------- | ------------------------------------- | ------ | -------------------- |
| One seat, one crowd          | 100      | 1 `HELD`, 99 `SEAT_UNAVAILABLE`       | 646    | passed, 0 violations |
| Overlapping groups of 3      | 100      | 5 holds, 95 `SEAT_UNAVAILABLE`        | 381    | passed, 0 violations |
| Duplicate webhooks           | 20       | 20 deliveries, **1 order**            | 77     | passed, 0 violations |
| Door race (Gate A vs Gate B) | 20       | **1 `ADMITTED`**, 19 `ALREADY_USED`   | 73     | passed, 0 violations |
| Two runs started at once     | 2        | one ran, the other got 429 `LAB_BUSY` | —      | —                    |

The first route run failed with `UPDATE requires a WHERE clause`: Supabase's API connections load `pg_safeupdate`, which the pgTAP suite (running as `postgres`) does not. The two lease updates now say `where singleton`. This is why the route was exercised against the real API, not only in SQL.
