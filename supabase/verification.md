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

## Phases 2-4 (2026-11-18): written, database tests not yet run

| Check                                                                                 | Result                                           |
| ------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Hosted schema inspected through a read-only connection                                | Done; see the hosted status in `README.md`       |
| `pnpm typecheck`                                                                      | Passed                                           |
| Vitest (mappers, error codes, test cards, lobby estimate, decline-and-retry checkout) | **15 files, 75 tests passed**                    |
| `pnpm build` with `NEXT_PUBLIC_DATA_SOURCE=supabase`                                  | Passed                                           |
| Secret-key code absent from browser bundles (`.next/static` searched)                 | Passed                                           |
| Five new migrations applied to a fresh local database                                 | **Not run**: Docker Desktop was not running      |
| `tests/booking_test.sql` and the updated Phase 1 suite                                | **Not run**                                      |
| `scripts/concurrency-test.mjs`                                                        | **Not run**                                      |
| Hosted deployment                                                                     | **Not done**: the hosted connection is read-only |

The migrations and tests were reviewed by reading them, not by running them. Treat them as unverified until `supabase test db` and the concurrency script pass locally. Record those results here.

## Phase 1 boundaries

- No reservation RPC, reservation expiry engine, checkout, orders, tickets, realtime, or 100-user concurrency test has been implemented in Phase 1 (added in Phases 2-4 above).
- Blocked fixture seats are configuration exclusions, not sales or holds.
- Frontend event/venue/booking adapters are unchanged mocks. Generated database types are ready for Phase 2 and are not yet wired into those adapters.
- Existing browser journeys were not rerun for this SQL-only phase; the 59 existing unit tests and TypeScript check were rerun.
- Hosted profile/signup-trigger compatibility, hosted RLS, and hosted Auth password settings remain unverified. Run the read-only inspection first; do not blindly apply the baseline to an existing project.
