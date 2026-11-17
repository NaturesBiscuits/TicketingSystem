# Ticketing frontend

A Next.js App Router frontend for an event ticketing platform. Authentication and account profiles use Supabase Auth and the `public.profiles` table. Discovery, seating, reservations, checkout, tickets, and organizer tools still use typed asynchronous mock services. There is no booking backend or real payment integration yet.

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

Authentication requires `apps/web/.env.local`; copy `apps/web/.env.example` and fill in the project URL and publishable key. Restart the development server after changing them. `.env.local` is ignored by Git. Never use a secret or service-role key in a `NEXT_PUBLIC_` variable. Public discovery and mock booking do not need Supabase. Font assets are installed locally via Fontsource.

## Supabase authentication setup

1. Enable Email/password sign-ups and **Confirm email** in Supabase Authentication. Set **Email OTP length** to **8** and **Email OTP expiration** to **600 seconds**. The frontend expects eight-digit codes; `apps/web/src/constants/auth.ts` shares the length and validation between the form and auth service.
2. Configure Authentication → URL Configuration with Site URL `http://127.0.0.1:3000`. Add these redirect URLs (plus their production equivalents when deploying):

   ```text
   http://127.0.0.1:3000/auth/callback
   http://127.0.0.1:3000/auth/callback?next=/reset-password
   http://127.0.0.1:3000/auth/confirm
   ```

3. The SQL setup must provide `public.profiles` with `id` referencing `auth.users(id)`, `name`, `role` (`CUSTOMER`, `ORGANIZER`, or `ADMIN`), and `created_at`. The signup trigger must create a Customer profile from `raw_user_meta_data.name`. Existing Auth accounts need profiles too. RLS must allow users to select/update their own row, with authenticated updates granted only on the `name` column. Clients must never be able to change `role`.
4. Apply the branded confirmation and password-reset templates using [the email setup instructions](supabase/templates/README.md). Paste [confirm-signup.html](supabase/templates/confirm-signup.html) into **Confirm signup**, and [reset-password.html](supabase/templates/reset-password.html) into **Reset Password**. These files must be saved in the Supabase dashboard to take effect.

5. Set up a custom SMTP provider for reliable email delivery to your users. Supabase's default mail service has recipient restrictions and rate limits.

Signup opens `/verify-email` when confirmation is required. Users enter the emailed code, can request another after 60 seconds, and are signed in after Supabase verifies it. A 10-minute countdown survives refreshes; Supabase enforces the actual expiry. Only the pending email and send timestamp are saved in session storage. The screen also accepts an email manually, so it works in another browser. Login reads roles from profiles. Browser cookies persist sessions; the Next.js proxy refreshes them. Auth changes reset cached queries. Older confirmation links remain supported. The shared Email OTP expiration setting also makes password reset links expire after 10 minutes.

To verify manually: create an account at `/register`, enter the emailed code at `/verify-email`, edit your name at `/profile`, reload, sign out, and sign back in. Also test an incorrect code, expiry, resending after 60 seconds, and password recovery. Check Authentication → Users and Table Editor → profiles for the new account. An HTTP 401 or invalid API key error still requires correcting the project URL/key; frontend setup cannot bypass it.

For an organizer test account, create a confirmed Auth user, then promote that specific profile through the trusted SQL Editor. Public registration always creates a Customer. Organizer event editing is still a local mock demonstration; database/API authorization for event management belongs to the booking backend phase.

## Routes

| Route                                                                                     | Purpose                                                                        |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `/`                                                                                       | Homepage, search, featured/upcoming events, categories, venues                 |
| `/events`                                                                                 | Name/category/date/city filters, date/price sorting, pagination                |
| `/events/[eventId]`                                                                       | Event details, live mock availability, seat map, booking summary               |
| `/venues`                                                                                 | Venue details and seating previews                                             |
| `/checkout/[reservationId]`                                                               | Held seats, timestamp-based countdown, mock confirmation/cancellation          |
| `/orders/[orderId]/confirmation`                                                          | Confirmed order and ticket links                                               |
| `/my-tickets`                                                                             | Upcoming/past tickets, details, QR placeholder                                 |
| `/orders`                                                                                 | Order history                                                                  |
| `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/profile` | Supabase authentication, code confirmation, password recovery, profile editing |
| `/organizer/dashboard`                                                                    | Sales overview, reservation statistics, basic charts                           |
| `/organizer/events`, `/organizer/events/new`, `/organizer/events/[eventId]/edit`          | Event listing, creation/editing, per-section pricing, seating preview          |
| `/organizer/venues`                                                                       | Venue creation/configuration, sections, rows, seats, prices                    |
| `/organizer/analytics`                                                                    | Sales and reservation analytics with accessible data table                     |

## Try a booking

1. Discover an event, or open `/events/after-hours`.
2. Pick available seats (up to 8). Held and sold seats are disabled. A selection alone does not reserve anything.
3. Choose **Reserve seats**. The service checks current mock availability before creating a 10-minute hold.
4. Refresh checkout: the original `expiresAt` remains in browser storage.
5. Confirm the simulated payment, or cancel to release the seats.
6. Open **My tickets** and **View ticket**. The QR is explicitly a placeholder.

Booking still works as a guest demo customer and uses local browser data independently of Supabase account profiles. Demo orders and tickets are not real account records or protected booking data. Supabase sign-in uses real credentials; Organizer and Admin profiles open the organizer workspace. Passwords are handled by Supabase Auth and are never written to the mock state.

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

## Connect the booking backend later

Phase 1 now has a versioned database foundation, local fixtures, and RLS/constraint tests. See [the Supabase development guide](supabase/README.md) for setup, schema decisions, verification, and the read-only hosted preflight. The frontend services below still use mocks; database migrations have not been applied to the hosted project.

1. Implement `services/contracts` with a centralized authenticated REST client and swap facade exports in `services/index.ts`. Keep `APIError` codes stable for the UI.
2. Make the backend authoritative for availability, reservation ownership, expiry, totals, and idempotent confirmation. Use atomic database reservation operations; client selection does not guarantee a hold.
3. Forward and validate the Supabase access token in the backend. Use its verified user ID for reservation/order ownership and enforce profile roles. Supabase Auth/profile integration is already implemented; current organizer visibility does not authorize real booking operations.
4. Replace `availabilityService` with a Supabase Realtime adapter implementing `SeatAvailabilitySubscription`. Hold/release/sold/expiry messages invalidate the query snapshot. **On reconnect, always fetch a new authoritative snapshot.** Do not reconstruct state solely from deltas.
5. Add real payment/order state transitions and backend concurrency tests in the backend phase.

The current subscription listens for local changes, tab storage events, and browser reconnection. The UI also polls seat availability every 15 seconds and active reservations every 5 seconds. These are mock update demonstrations, not a real Realtime connection.

## Design and accessibility

`src/app/tokens.css` defines the orange `#F54927`, pink `#FFF2F2`, neutral supporting colors, Barlow Condensed / DM Sans typography, spacing, radii, and content width. `globals.css` supplies a temporary editorial layout. Restyle these tokens and shared primitives when final designs arrive.

Native keyboard-operable seat buttons expose selection with `aria-pressed`; held/sold seats are disabled. Forms use labels and described validation errors. Radix manages dialog focus, Escape dismissal, and focus restoration. Loading/error/empty/success states, skip navigation, reduced motion, chart data tables, and mobile navigation are included.

## Tests

Vitest/RTL covers Supabase auth success/errors, confirmation-required signup, trusted profile roles, name-only updates, password recovery, login UI, and the existing booking behaviors. These tests stub Supabase and do not create remote accounts. Playwright covers invalid login, confirmation-required signup, invalid email links, and the primary mock booking journeys. Browser auth tests intercept Supabase responses and require the public URL/key to be configured. The organizer journey requires `E2E_ORGANIZER_EMAIL` and `E2E_ORGANIZER_PASSWORD` environment variables for a confirmed Organizer/Admin test account; otherwise it is skipped. Keep those credentials out of committed files.

Real concurrent database booking tests belong to the future backend implementation.
