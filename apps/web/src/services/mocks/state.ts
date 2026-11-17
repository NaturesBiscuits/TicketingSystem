import type {
  AvailabilityUpdate,
  Event,
  Order,
  Reservation,
  Ticket,
  User,
  Venue,
} from "@/types/domain";
import { APIError } from "@/services/errors";
import { demoUser, events, physicalSeats, venues } from "./seed";

export const MOCK_STORAGE_KEY = "ticketing-mock-v1";
export const MOCK_CHANGE_EVENT = "ticketing:mock-change";
export interface MockState {
  version: 1;
  events: Event[];
  venues: Venue[];
  reservations: Reservation[];
  orders: Order[];
  tickets: Ticket[];
  user: User | null;
  /** Added after v1; absent in older saved demo state. */
  wishlist?: { eventId: string; savedAt: string }[];
}
function initialState(): MockState {
  const past = events.find((e) => e.id === "last-summer")!;
  const venue = venues.find((v) => v.id === past.venueId)!;
  const seat = physicalSeats(venue)[0];
  const item = {
    seatId: seat.id,
    sectionName: venue.sections[0].name,
    row: seat.row,
    number: seat.number,
    price: venue.sections[0].defaultPrice,
  };
  return structuredClone({
    version: 1,
    events,
    venues,
    reservations: [],
    user: null,
    orders: [
      {
        id: "order-sample",
        reservationId: "reservation-sample",
        eventId: past.id,
        userId: demoUser.id,
        total: item.price,
        status: "CONFIRMED",
        createdAt: past.startsAt,
        ticketIds: ["ticket-sample"],
        requestKey: "sample",
      },
    ],
    tickets: [
      {
        id: "ticket-sample",
        orderId: "order-sample",
        eventId: past.id,
        userId: demoUser.id,
        seat: item,
        status: "USED",
        issuedAt: past.startsAt,
      },
    ],
  });
}
let memory = initialState();
export function readState(): MockState {
  if (typeof window === "undefined") return structuredClone(memory);
  try {
    const raw = window.localStorage.getItem(MOCK_STORAGE_KEY);
    if (!raw) return structuredClone(memory);
    const parsed = JSON.parse(raw) as MockState;
    if (
      parsed.version !== 1 ||
      !Array.isArray(parsed.events) ||
      !Array.isArray(parsed.reservations)
    )
      throw new Error("Invalid mock state");
    return parsed;
  } catch {
    throw new APIError(
      "STORAGE_ERROR",
      "The local demo data could not be read. Clear this site's stored data to restart the demo.",
    );
  }
}
export function writeState(state: MockState, update?: AvailabilityUpdate) {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(state));
    } catch {
      throw new APIError(
        "STORAGE_ERROR",
        "This demo needs browser storage. Enable local storage and try again.",
      );
    }
  }
  memory = structuredClone(state);
  if (typeof window !== "undefined")
    window.dispatchEvent(
      new CustomEvent(MOCK_CHANGE_EVENT, { detail: update }),
    );
}
export function expireHolds(state: MockState): boolean {
  let changed = false;
  state.reservations.forEach((r) => {
    if (r.status === "ACTIVE" && Date.parse(r.expiresAt) <= Date.now()) {
      r.status = "EXPIRED";
      changed = true;
    }
  });
  return changed;
}
export function getState(): MockState {
  const state = readState();
  const expiringEvents = [
    ...new Set(
      state.reservations
        .filter(
          (r) => r.status === "ACTIVE" && Date.parse(r.expiresAt) <= Date.now(),
        )
        .map((r) => r.eventId),
    ),
  ];
  if (expireHolds(state)) {
    writeState(state);
    if (typeof window !== "undefined")
      expiringEvents.forEach((eventId) =>
        window.dispatchEvent(
          new CustomEvent(MOCK_CHANGE_EVENT, {
            detail: {
              type: "RESERVATION_EXPIRED",
              eventId,
            } satisfies AvailabilityUpdate,
          }),
        ),
      );
  }
  return state;
}
export const activeUserId = (state: MockState) => state.user?.id ?? demoUser.id;
export const uid = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export type MockScenario =
  | "NONE"
  | "SEAT_UNAVAILABLE"
  | "RESERVATION_EXPIRED"
  | "NETWORK_ERROR"
  | "INVALID_REQUEST"
  | "DUPLICATE_CONFIRMATION";
let scenario: MockScenario = "NONE";
export const mockControlsEnabled =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_ENABLE_MOCK_CONTROLS === "true";
export function setMockScenario(value: MockScenario) {
  if (mockControlsEnabled) scenario = value;
}
export function consumeScenario(): MockScenario {
  const next = scenario;
  scenario = "NONE";
  return next;
}
export async function latency() {
  await new Promise((resolve) =>
    setTimeout(resolve, process.env.NODE_ENV === "test" ? 10 : 350),
  );
}
export function resetMockState() {
  memory = initialState();
  scenario = "NONE";
  if (typeof window !== "undefined")
    window.localStorage.removeItem(MOCK_STORAGE_KEY);
}
