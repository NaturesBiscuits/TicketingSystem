# Ticketing

[![CI](https://github.com/NaturesBiscuits/TicketingSystem/actions/workflows/ci.yml/badge.svg)](https://github.com/NaturesBiscuits/TicketingSystem/actions/workflows/ci.yml)

An event ticketing platform where **a seat can be sold exactly once**, even when a crowd clicks it at the same instant. Fans discover events, pick seats on a live map, hold them for 10 minutes, pay through a simulated gateway and get a QR door pass. Organizers build venues and events, run a waiting room for high-demand shows and scan tickets at the door.

The booking guarantees live in PostgreSQL, not in the browser, and the site lets you test them yourself: the **Concurrency Lab** sends 100 bots at the real booking engine and shows what the database saw, and its group seating race shows what happens to friends who lose part of their group.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Supabase (Postgres, Auth, Realtime, pg_cron) · TanStack Query · Zustand · Vitest · Playwright · pgTAP · Vercel

---

## Contents

- [Try it](#try-it)
- [Features](#features)
- [How a seat is sold exactly once](#how-a-seat-is-sold-exactly-once)
- [Keeping a group together](#keeping-a-group-together)
- [The Concurrency Lab](#the-concurrency-lab)
- [Architecture](#architecture)
- [Security model](#security-model)
- [Testing and CI](#testing-and-ci)
- [Deployment](#deployment)
- [Routes](#routes)
- [Further reading](#further-reading)

## Try it

The site runs against a live Supabase database.

1. **Run a race.** Open **Concurrency lab** (the green box at the right of the header), keep 100 bots on _One seat, one crowd_ and press run. One bot gets the seat, 99 are refused, and the terminal on the right shows every request as Postgres answered it.
2. **Watch groups collide.** Switch to the lab's **Group seating** tab and send the crowd. Groups of 1 to 4 grab overlapping seats at once; pick any refused fan to see the options they were offered on the whole seat map, and what happened when they raced again.
3. **Book a seat.** Sign in with the sample account shown on `/login` (one click fills it in), open an event, pick seats and choose **Reserve seats**. Pay with a test card from the checkout page.
4. **Open your pass.** Go to **My tickets** → **View ticket** to see the QR door pass.
5. **Bring friends.** On an event, set _Seats together for_ to 4 and press **Find seats**. To see a group get split, select two seats in one window, take one of them in a second window, then press **Reserve seats** in the first.

The sample account is shared by every visitor. Its password and email can't be changed, and its bookings are wiped every night at 03:00 (Asia/Manila).

## Features

### For fans

- **Discovery.** Search, filter by category, date and city, sort by date or price, and browse venues.
- **Live seat map.** Seats turn held or sold the moment someone else takes them, through Supabase Realtime. The map resyncs after every reconnect, so a missed message can't leave it wrong.
- **See the crowd.** Anonymous Realtime Presence shows how many fans are on the map and which seats others have selected.
- **Groups stay together.** _Seats together for N_ finds the best free seats for a party of up to 8: side by side if any row has room, otherwise one row behind the other, otherwise as close together as possible. If another fan takes part of your group first, you're asked how to continue before anything is held. See [Keeping a group together](#keeping-a-group-together).
- **Holds, not carts.** **Reserve seats** holds up to 8 seats for 10 minutes, all or nothing. The countdown survives refreshes and a reminder follows you around the site.
- **Simulated checkout.** Test cards cover approve, decline, insufficient funds, a lost gateway reply and a duplicate webhook. Retrying is always safe: one payment, one order, one ticket per seat.
- **QR door passes.** Each ticket carries a 128-bit secret that only its owner can fetch. Upcoming and past tickets, order history and a wishlist of saved events.
- **Waiting room.** High-demand events can put fans in a first-come, first-served lobby and let them in a few at a time.
- **Accounts.** Email and password sign-up confirmed with an 8-digit code, password recovery, profile editing, and sign-in that returns you to the page you came from.

### For organizers

- **Venues and seating.** Build venues with sections, rows and seats, and preview the layout.
- **Events and pricing.** Create and edit events with per-section price tiers and per-seat inventory. Published events are frozen, so nobody can change the price or layout under a fan who is mid-checkout.
- **Waiting-room settings.** How many fans shop at once and how long each one gets.
- **Door check-in.** Paste or camera-scan a pass. The first scan admits; every later scan, at any gate, is refused with where and when the ticket was used. Includes a live check-in log.
- **Dashboard and analytics.** Sales and reservation statistics, aggregated in the database, with charts and accessible data tables.

Organizer access is never self-service: sign-up always creates a Customer, and a trusted administrator promotes an account in SQL.

### For reviewers

- **Concurrency Lab** (`/lab`, set apart in the header as a green box): four races against the real booking engine with a read-only Postgres terminal and a public scoreboard, and a group seating race (`/lab/groups`). See [below](#the-concurrency-lab).
- **Light and dark themes**, keyboard-operable seat buttons (`aria-pressed`), labelled forms with described errors, focus-managed dialogs, skip navigation, reduced motion, and data tables behind every chart.

## How a seat is sold exactly once

Every multi-row operation is a single Postgres function, so it either fully happens or not at all.

```text
 Fan clicks "Reserve"          Fan pays                        Gateway webhook
        │                         │                                  │
        ▼                         ▼                                  ▼
 reserve_seats()  ──────▶  start_payment()  ──────▶  complete_payment()  (server only)
 lock seat rows,           PENDING payment for       seats HELD → SOLD, order,
 claim only free ones,     the held amount;          one ticket per seat;
 all or nothing            idempotency key           a replay returns the same order
```

1. **Hold.** `reserve_seats` locks the requested seat rows in a fixed order (so overlapping requests can't deadlock) and claims them with one conditional `UPDATE … WHERE status is free`. If fewer rows match than were asked for, the whole transaction rolls back. The second fan doesn't wait: they get `SEAT_UNAVAILABLE` as soon as the first one commits.
2. **Pay without holding a lock.** `start_payment` creates a pending payment. Its idempotency key means a retry returns the same payment.
3. **Confirm.** The simulated gateway (`/api/payments/charge`) calls `complete_payment` with the server-only key. One transaction marks the seats sold, creates the order and tickets, and confirms the reservation.
4. **Last line of defence.** Unique constraints allow one ticket per seat per event and one order per reservation and per payment. A `CHECK` makes impossible seat states (held with no owner, sold with no reservation) unrepresentable.
5. **No ghost seats.** A hold past its deadline reads as available everywhere at once, even before the cleanup job (pg_cron, every minute) runs. A payment that lands after its hold lapsed is recorded as refunded and sells nothing.

The same pattern protects the rest of the system:

- **Door check-in** is one conditional `UPDATE … SET status = 'USED' WHERE status = 'VALID'`. Two gates scanning one pass at once: one admits, the other gets `ALREADY_USED`.
- **The waiting room** admits fans first-come, first-served under a per-event advisory lock, and `reserve_seats` refuses fans who skipped the lobby page.

**Deliberately single-region.** A second region that also sells seats would, during a network partition, let both sides sell the same seat. Real ticketing systems keep one writer per event's inventory and scale out by partitioning that writer, not by replicating writes.

## Keeping a group together

Two friends pick seats 1 and 3; another fan holds seats 1 and 2 a moment earlier. Holds are all or nothing, so the friends' request fails and nothing is held. The site then asks them instead of quietly letting one ticket through:

| Option                                 | What it offers                                                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Keep your seats and sit together**   | The seats they still have, plus the free seats that keep the group tightest (here: seat 3 and seat 4, side by side) |
| **Move everyone side by side**         | The whole party in the nearest row with room, or one row behind the other if no row has room                        |
| **Stay close to your spot**            | The tightest group near their original spot, when it differs from the two above                                     |
| **Buy only the seats still available** | Just the seats that weren't taken, stating how many people in the group would need to book separately               |

Picking an option shows it on **the whole seat map**: their new seats, the seats just taken from them, and everything else that's taken or free. The most together option is pre-selected and marked _Best match_, each option states the price difference, and the options update live while the pop-up is open. A fan who wanted **one seat** gets the three closest free seats instead, each described from the seat they lost ("Same row, 1 seat along", "1 row closer to the stage").

The pop-up appears whenever the group is incomplete: when the live map shows a seat was taken, when **Reserve seats** is pressed with seats missing, and when a hold fails because someone got there first.

**How the planner ranks seats** (`apps/web/src/features/seating/lib/group-seating.ts`):

1. **Geometry.** The seat map becomes rows from the stage back (a walkway counts between sections) and seats left to right, centred the way the map draws them, so rows of different widths line up.
2. **Candidates.** Every unbroken run of N free seats in one row; groups split over 2–4 consecutive rows of a section, each part an unbroken run lined up on a shared centre (8 people → 4 + 4, 5 + 3, …); and, for scattered seats, groups grown from each nearby seed by always adding the closest free seat.
3. **Score.** Side by side beats one-behind-the-other, which beats scattered. Within each kind, the planner prefers seats near where the fan wanted to sit (or front and centre when they haven't picked), the same price and section, well-aligned and balanced rows, and seats no other fan is eyeing right now (from live presence).
4. **Must-keep seats.** "Keep your seats" plans must contain the seats the fan still holds in their selection.

It runs in the browser on the seat map the page already has (about 10–20 ms on a 660-seat venue) and only suggests: the database still decides every hold, all or nothing. A stale suggestion can only fail, never split a group, and a failed hold brings fresh options. The lab's [group seating race](#group-seating-race) runs the same planner against the real database with a crowd.

## The Concurrency Lab

`/lab` lets any visitor check the claims above instead of taking them on trust.

| Race                    | What happens                                              | Expected result                           |
| ----------------------- | --------------------------------------------------------- | ----------------------------------------- |
| **One seat, one crowd** | Up to 100 bots try to hold seat A1 at the same instant    | Exactly 1 winner                          |
| **Overlapping groups**  | Bots each grab 3 seats side by side, colliding everywhere | No seat in two holds, no half-held groups |
| **Duplicate webhooks**  | One payment's webhook is delivered many times at once     | 1 order, 1 ticket per seat                |
| **Door race**           | Many scanners at two gates scan the same ticket           | 1 admission                               |

**How a run works**

1. The browser calls the server route `/api/lab/run`. It holds the server-only key, so the browser never can.
2. `lab_begin_visitor` checks the run budget, takes a one-run-at-a-time lease and resets the sandbox event.
3. The route fires N requests at once. Each one is its own HTTP call and its own transaction, acting as one of 100 credential-less lab bots through the **real** `reserve_seats`, `complete_payment` and check-in functions.
4. `lab_snapshot` reads the sandbox rows, then `lab_finish` has the database audit itself: seats in two holds, partial holds, extra orders, duplicate tickets, double admissions. The run is recorded on the public scoreboard.

**The read-only Postgres terminal.** Each racing call runs through a traced wrapper (`lab_reserve_traced`, `lab_webhook_traced`, `lab_scan_traced`). It records the backend process id, the transaction id and the database's own clock, and turns a refusal into data while still rolling its work back. The terminal shows these values in psql style: 100 requests served by about 10 pooled connections as 100 separate transactions, each error Postgres raised, the rows as stored, and the audit. Nothing in it is typed or simulated by the page.

### Group seating race

The lab's second tab (`/lab/groups`) puts [Keeping a group together](#keeping-a-group-together) under real contention. The left side is the race; the right side is what each refused fan is offered.

1. The server (`/api/lab/groups`) makes a random crowd of 6–24 fans, each booking for a party of 1 to 4. Most aim for the front rows and the middle, so their seats overlap.
2. **Round 1:** every fan's hold is sent at the same instant through the real `reserve_seats`. Each group gets every seat it asked for, or nothing.
3. The server reads who holds what from the database (`lab_snapshot`) and gives every refused fan the booking pop-up's options on that seat map. Simulated fans take the best match.
4. **Rounds 2 and 3:** the refused fans race again, all at once. Two of them can be offered the same free seats, so they collide again, and the database settles it the same way.
5. `lab_finish` audits the sandbox: no seat in two holds, no half-held group.

Pick any refused fan to see why they lost ("Fan 1 got Row A · Seat 6 a moment earlier"), every option they had on the whole seat map, the one they took, and whether they got it in the next round.

**Protecting the free tier.** Runs are budgeted in the database: 3 per visitor every 10 minutes and 60 per hour across the site (shared by both tabs), with a countdown on the button when you run out. A visitor is an HMAC of their IP address computed by the server; the address itself is never stored, and visits are deleted after a day. Bots can act only on the sandbox event, which is hidden from the catalogue, and every acting `lab_*` function is callable only with the server key.

## Architecture

```text
Browser (React 19)
  ├─ components & hooks ──▶ @/services facade ──▶ Supabase adapters ──▶ Postgres functions (RLS)
  │                                           └─▶ mock adapters (localStorage, previews and CI)
  ├─ TanStack Query: server snapshots (events, seats, reservations, tickets)
  ├─ Zustand: UI filters and local seat selection only
  └─ Supabase Realtime: seat broadcasts and presence
Next.js server
  ├─ proxy.ts: refreshes the Supabase session cookie
  ├─ /api/payments/charge: simulated gateway + webhook (secret key)
  ├─ /api/lab/run: lab races (secret key)
  └─ /api/lab/groups: group seating race (secret key)
```

- **One facade, two backends.** Components import only from `@/services`. `NEXT_PUBLIC_DATA_SOURCE=supabase` (production) selects the Supabase adapters; anything else selects typed, browser-only mocks used for frontend previews and the CI build. Both sides share contracts in `services/contracts/` and the same `APIError` codes, with Postgres errors mapped in `services/supabase/errors.ts`.
- **Database rows never reach React.** `services/supabase/mappers.ts` converts UUIDs, price tiers and flexible seat labels into the domain types in `types/domain.ts`.
- **Domain rules.** Money is integer PHP centavos end to end. A physical `Seat` (venue layout) is separate from an `EventSeat` (per-event price and availability).
- **Double-submit guard.** `hooks/use-exclusive-action.ts` blocks repeated reserve and confirm clicks synchronously, before any request leaves the browser. The database is still the real guarantee.

```text
apps/web/src/
  app/                  Routes in groups: (public) (auth) (customer) (organizer), plus api/
  features/<domain>/    Events, seating, reservations, checkout, tickets, waiting room,
                        wishlist, check-in, organizer, auth, lab
  services/             Facade, contracts, Supabase adapters, mocks
  components/ui/        Data-free, shadcn-style primitives (Radix)
  hooks/ stores/ lib/   Query hooks, Zustand stores, Supabase clients, test cards
supabase/
  migrations/           Ordered schema, RLS, functions, cron jobs
  tests/                pgTAP suites
scripts/                HTTP race tests (local stack only)
```

## Security model

- **Row Level Security on every table.** Client writes go through `SECURITY DEFINER` functions in a private schema that check who is calling and whether they belong to the organizer.
- **Roles can't be self-assigned.** `profiles.role` is never client-writable, and signup always creates a Customer.
- **Secret keys stay on the server.** Only the payment and lab routes use `SUPABASE_SECRET_KEY`. The browser gets the publishable key alone.
- **Door passes can't be forged.** The pass secret is never exposed as a column; only the ticket's owner can fetch it. A wrong secret and an unknown ticket give the same `INVALID` answer.
- **Realtime leaks nothing.** Seat broadcasts carry only the seat id and status: no fan ids, reservation ids or prices.
- **The shared sample account is locked.** A trigger on `auth.users` keeps its password, email and phone unchanged, and a nightly job resets only that account's activity.
- **Payments are always simulated.** No card number is stored, only the last four digits.

## Testing and CI

| Layer                                           | What it covers                                                                                                                                                                                                                                                               |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **pgTAP** (`supabase/tests/`)                   | Permissions per role, all-or-nothing holds, expiry and reclaim, idempotent payments and webhooks, refunds after expiry, one ticket per seat, waiting-room enforcement, check-in, the demo-account lock and reset, the lab's lease, audit, traces, run budgets and group race |
| **HTTP races** (`scripts/concurrency-test.mjs`) | Real concurrent requests: 200 fans on one seat, overlapping groups, simultaneous webhooks, scanners at two gates                                                                                                                                                             |
| **Vitest + Testing Library**                    | Auth flows, row mappers, error mapping, test cards, checkout retry, the group-seating planner and pop-up, presence, the QR pass, the scanner, the lab's planning, terminal transcript and group race                                                                         |
| **Playwright**                                  | Sign-in and sign-up journeys, invalid email links, the main booking journeys, and two fans racing for overlapping seats in two tabs                                                                                                                                          |

GitHub Actions ([`ci.yml`](.github/workflows/ci.yml)) runs on every push: format check, type check, unit tests and a production build, then starts a disposable Supabase stack and runs the database lint, every pgTAP suite and the 200-fan race. What has been verified by hand is logged in [`supabase/verification.md`](supabase/verification.md).

## Deployment

- **App:** Vercel, with `NEXT_PUBLIC_DATA_SOURCE=supabase`, the project URL and publishable key, and the server-only `SUPABASE_SECRET_KEY`.
- **Database:** Supabase, with the migrations in `supabase/migrations/`. Two data files are loaded once: `lab-catalog.sql` (the lab's sandbox venue, event and bots) and `demo-account.sql` (the shared sample account).
- **Scheduled jobs (pg_cron):** expired holds are released every minute, and the sample account is reset nightly.
- **Staying awake:** free Supabase projects pause after a week without traffic. [`keep-alive.yml`](.github/workflows/keep-alive.yml) reads the catalogue and signs in with the sample account every Monday and Thursday, and a failed run sends an email.
- **Email:** sign-up confirmation and password-reset templates are in [`supabase/templates/`](supabase/templates/README.md).

## Routes

| Route                                                                                     | Purpose                                                            |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `/`                                                                                       | Homepage: search, featured and upcoming events, categories, venues |
| `/events`                                                                                 | Filters, sorting and pagination                                    |
| `/events/[eventId]`                                                                       | Event details, live seat map, booking summary                      |
| `/events/[eventId]/queue`                                                                 | Waiting room for high-demand events                                |
| `/venues`                                                                                 | Venue details and seating previews                                 |
| `/lab`, `/lab/groups`                                                                     | Concurrency Lab: the races, and the group seating race             |
| `/checkout/[reservationId]`                                                               | Held seats, countdown, simulated payment                           |
| `/orders`, `/orders/[orderId]/confirmation`                                               | Order history and confirmation                                     |
| `/my-tickets`                                                                             | Upcoming and past tickets, wishlist, QR door passes                |
| `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/profile` | Accounts                                                           |
| `/organizer/dashboard`, `/organizer/analytics`                                            | Sales and reservation statistics                                   |
| `/organizer/events`, `/organizer/events/new`, `/organizer/events/[eventId]/edit`          | Events, pricing, inventory                                         |
| `/organizer/venues`                                                                       | Venues, sections, rows and seats                                   |
| `/organizer/check-in`                                                                     | Door scanner and live check-in log                                 |
| `/api/payments/charge`, `/api/lab/run`, `/api/lab/groups`                                 | Server routes that hold the secret key                             |

## Further reading

- [`supabase/README.md`](supabase/README.md): every migration, table protections, the permission matrix, and the booking engine in depth.
- [`supabase/verification.md`](supabase/verification.md): what has been run and observed.
- [`supabase/templates/README.md`](supabase/templates/README.md): the branded confirmation and password-reset emails.
