# Ticketing frontend

A Next.js App Router frontend for an event ticketing platform. Discovery, seating, reservations, checkout, tickets, authentication, and organizer tools use typed asynchronous mock services. No backend server, database, authentication provider, or payment integration is configured.

## Run locally

Requirements: Node.js 20.9+ and pnpm 11.5.2 (the pinned package manager).

```sh
pnpm install
pnpm dev
```

Open <http://127.0.0.1:3000>. On Windows with PowerShell script execution disabled, use `pnpm.cmd` in place of `pnpm`.

```sh
pnpm typecheck       # Generate Next route types and check strict TypeScript
pnpm test            # Vitest + React Testing Library
pnpm build           # Optimized production build, including TypeScript checking
pnpm start           # Serve the production build
pnpm --filter web exec playwright install chromium
pnpm test:e2e        # Playwright starts/reuses the local development server
pnpm format         # Format the workspace with Prettier
pnpm format:check   # Check formatting without changes
```

No environment variables or API keys are required. Font assets are installed locally via Fontsource; runtime does not need a font CDN.

## Routes

| Route                                                                            | Purpose                                                               |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `/`                                                                              | Homepage, search, featured/upcoming events, categories, venues        |
| `/events`                                                                        | Name/category/date/city filters, date/price sorting, pagination       |
| `/events/[eventId]`                                                              | Event details, live mock availability, seat map, booking summary      |
| `/venues`                                                                        | Venue details and seating previews                                    |
| `/checkout/[reservationId]`                                                      | Held seats, timestamp-based countdown, mock confirmation/cancellation |
| `/orders/[orderId]/confirmation`                                                 | Confirmed order and ticket links                                      |
| `/my-tickets`                                                                    | Upcoming/past tickets, details, QR placeholder                        |
| `/orders`                                                                        | Order history                                                         |
| `/login`, `/register`, `/forgot-password`, `/profile`                            | Mock identity, recovery preview, profile editing                      |
| `/organizer/dashboard`                                                           | Sales overview, reservation statistics, basic charts                  |
| `/organizer/events`, `/organizer/events/new`, `/organizer/events/[eventId]/edit` | Event listing, creation/editing, per-section pricing, seating preview |
| `/organizer/venues`                                                              | Venue creation/configuration, sections, rows, seats, prices           |
| `/organizer/analytics`                                                           | Sales and reservation analytics with accessible data table            |

## Try a booking

1. Discover an event, or open `/events/after-hours`.
2. Pick available seats (up to 8). Held and sold seats are disabled. A selection alone does not reserve anything.
3. Choose **Reserve seats**. The service checks current mock availability before creating a 10-minute hold.
4. Refresh checkout: the original `expiresAt` remains in browser storage.
5. Confirm the simulated payment, or cancel to release the seats.
6. Open **My tickets** and **View ticket**. The QR is explicitly a placeholder.

Booking works as a guest demo customer. Sign in with any valid email, a password of at least 8 characters, and a demo role. The Customer identity shares the guest’s bookings. Organizer and Admin open the organizer workspace. Registration edits the same local Customer demo identity; it does not create a real account. Passwords are validated in memory and never stored. Password recovery sends no email.

## Structure

```text
apps/web/
  src/app/                 App Router routes, route groups, global states, tokens
  src/components/ui/       Restylable shadcn-style primitives; Radix dialog/slot
  src/components/layout/   Header, footer, navigation, organizer sidebar
  src/components/shared/   Loading/error/empty states, headings, form fields
  src/features/            Events, seating, reservations, checkout, tickets, auth, organizer
  src/services/contracts/  Interfaces for future REST adapters
  src/services/mocks/      Seed catalogue, persistent state, filtering, selectors
  src/services/*.service.ts Typed asynchronous mock adapters
  src/hooks/               Query hooks, query keys, synchronous submission guard
  src/stores/              Zustand selection and persisted UI filters
  src/types/               Shared domain interfaces
  src/constants/           Route definitions
  e2e/                     Playwright browser journeys
```

React components use the service facade and query hooks. Shared UI primitives fetch no data. Query state owns event/seat/reservation/ticket snapshots; Zustand owns only UI filters and local selections. A physical `Seat` is separate from an `EventSeat` with event-specific price and availability. Monetary values are integer PHP centavos; form inputs convert decimal strings to centavos.

## Mock behavior and failure scenarios

The state is persisted under `ticketing-mock-v1` in local storage. It survives route changes and refreshes and is shared by tabs on the same origin. It is a development demonstration, with no secure identity, database locking, or cross-user/distributed transaction guarantees. Mock adapters are also usable in production builds for previewing the frontend.

Reads expire holds against their stored timestamps; polling/subscription notifications refresh availability. Seed data includes deterministic held/sold seats and a past sample ticket. Upcoming seed dates are relative to the first session initialization. After a booking or organizer edit, the catalogue is persisted with the rest of the state. To restart the demo, clear this origin’s local storage; `ticketing-ui-v1` separately stores discovery filters.

In development, expand **Development simulation controls** on event/checkout pages. Select a scenario and choose **Arm next request**:

- Seat unavailable: next reservation fails without a partial hold.
- Reservation expired: a new hold arrives expired, or the next confirmation expires its hold.
- Network error or invalid request: next booking operation fails clearly and can be retried.
- Duplicate confirmation: next confirmation returns a deterministic duplicate error.

Scenarios are one-shot and held in memory. Production hides these controls unless `NEXT_PUBLIC_ENABLE_MOCK_CONTROLS=true` is set at build time. They are diagnostics, never an authorization mechanism.

Normal confirmation is idempotent for the same reservation/request key, including a retry after refresh. A different request key after confirmation returns a duplicate error. Synchronous UI guards and pending states block repeated reserve/confirm submissions. Expired/cancelled holds cannot be confirmed. A venue with active or confirmed mock reservations cannot have its layout rewritten; an event with bookings cannot change venue. Existing reservation items retain their original prices.

## Connect NestJS and Supabase later

1. Implement `services/contracts` with a centralized authenticated REST client and swap facade exports in `services/index.ts`. Keep `APIError` codes stable for the UI.
2. Make the backend authoritative for availability, reservation ownership, expiry, totals, and idempotent confirmation. Use atomic database reservation operations; client selection does not guarantee a hold.
3. Replace mock identity with Supabase Auth session handling. Enforce roles and ownership on the backend; current organizer visibility is UX only.
4. Replace `availabilityService` with a Supabase Realtime adapter implementing `SeatAvailabilitySubscription`. Hold/release/sold/expiry messages invalidate the query snapshot. **On reconnect, always fetch a new authoritative snapshot.** Do not reconstruct state solely from deltas.
5. Add real payment/order state transitions and backend concurrency tests in the backend phase.

The current subscription listens for local changes, tab storage events, and browser reconnection. The UI also polls seat availability every 15 seconds and active reservations every 5 seconds. These are mock update demonstrations, not a real Realtime connection.

## Design and accessibility

`src/app/tokens.css` defines the orange `#F54927`, pink `#FFF2F2`, neutral supporting colors, Barlow Condensed / DM Sans typography, spacing, radii, and content width. `globals.css` supplies a temporary editorial layout. Restyle these tokens and shared primitives when final designs arrive.

Native keyboard-operable seat buttons expose selection with `aria-pressed`; held/sold seats are disabled. Forms use labels and described validation errors. Radix manages dialog focus, Escape dismissal, and focus restoration. Loading/error/empty/success states, skip navigation, reduced motion, chart data tables, and mobile navigation are included.

## Tests

Vitest/RTL covers event filtering, seat selection/disabled states, keyboard selection, selection limits, countdown/remount behavior, expired/cancelled holds, checkout confirmation, duplicate submissions, idempotent service calls, availability subscription notifications, deterministic failures, and navigation links. Playwright covers the primary booking journey through ticket viewing, checkout refresh persistence, cancellation, expired checkout, mobile navigation, organizer event creation/editing, and venue configuration.

Real concurrent database booking tests belong to the future backend implementation.
