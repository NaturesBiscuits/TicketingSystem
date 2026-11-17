import { describe, expect, it } from "vitest";
import {
  mapAnalytics,
  mapEvent,
  mapReservation,
  mapSeat,
  mapVenue,
  mapWaitingRoom,
  type EventRow,
  type VenueRow,
} from "./mappers";

const venueRow: VenueRow = {
  id: "v1",
  name: "Harbor Demo Hall",
  city: "Pasay",
  address: "1 Fictional Seaside Avenue",
  description: "",
  venue_sections: [
    {
      id: "s2",
      name: "Balcony",
      sort_order: 1,
      layout_data: { rows: ["C"], seatsPerRow: 4, defaultPrice: 80000 },
    },
    // Older layouts stored a row count instead of labels.
    {
      id: "s1",
      name: "Front",
      sort_order: 0,
      layout_data: { rows: 2, seatsPerRow: 16, defaultPrice: 300000 },
    },
  ],
};
const eventRow: EventRow = {
  id: "e1",
  organizer_id: "o1",
  venue_id: "v1",
  title: "After Hours Demo",
  subtitle: "",
  description: "",
  category: "Music",
  poster: "orange",
  featured: true,
  starts_at: "2026-12-01T11:00:00+00:00",
  status: "PUBLISHED",
  waiting_room_enabled: true,
  waiting_room_capacity: 2,
  waiting_room_window_minutes: 1,
  venue: venueRow,
  price_tiers: [
    { section_id: "s1", price_minor: 300000 },
    { section_id: "s2", price_minor: 80000 },
  ],
};

describe("supabase mappers", () => {
  it("orders sections and supports both row formats", () => {
    const venue = mapVenue(venueRow);
    expect(venue.sections.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(venue.sections[0].rows).toEqual(["A", "B"]);
    expect(venue.sections[1]).toMatchObject({
      rows: ["C"],
      seatsPerRow: 4,
      defaultPrice: 80000,
    });
  });
  it("derives prices and waiting room settings for an event", () => {
    expect(mapEvent(eventRow)).toMatchObject({
      minPrice: 80000,
      maxPrice: 300000,
      sectionPrices: { s1: 300000, s2: 80000 },
      waitingRoom: { enabled: true, capacity: 2, windowMinutes: 1 },
      startsAt: "2026-12-01T11:00:00.000Z",
    });
  });
  it("shows blocked seats as unavailable and parses text seat numbers", () => {
    const seat = mapSeat(
      {
        seat_id: "x",
        section_id: "s1",
        section_name: "Front",
        row_label: "A",
        seat_number: "12",
        price_minor: 300000,
        status: "BLOCKED",
      },
      "e1",
      "v1",
    );
    expect(seat).toMatchObject({
      id: "e1:x",
      status: "SOLD",
      price: 300000,
      seat: { number: 12, row: "A", venueId: "v1" },
    });
  });
  it("treats a lapsed active hold as expired before cleanup runs", () => {
    const row = {
      id: "r1",
      user_id: "u1",
      event_id: "e1",
      status: "ACTIVE" as const,
      created_at: "2026-11-18T00:00:00Z",
      expires_at: "2026-11-18T00:10:00Z",
      reservation_items: [
        {
          seat_id: "b",
          section_name: "Front",
          row_label: "A",
          seat_number: "10",
          price_minor: 1,
        },
        {
          seat_id: "a",
          section_name: "Front",
          row_label: "A",
          seat_number: "9",
          price_minor: 2,
        },
      ],
    };
    expect(mapReservation(row, Date.parse("2026-11-18T00:05:00Z")).status).toBe(
      "ACTIVE",
    );
    const expired = mapReservation(row, Date.parse("2026-11-18T00:10:00Z"));
    expect(expired.status).toBe("EXPIRED");
    expect(expired.seatIds).toEqual(["a", "b"]);
  });
  it("labels analytics days in Manila time", () => {
    const analytics = mapAnalytics({
      revenue: 5,
      ticketsSold: 1,
      activeReservations: 0,
      publishedEvents: 3,
      sales: [{ day: "2026-11-18", amount: 5 }],
      reservationCounts: [{ label: "active", count: 2 }],
    });
    expect(analytics.sales[0]).toEqual({ label: "Nov 18", amount: 5 });
  });
  it("maps the lobby snapshot", () => {
    expect(
      mapWaitingRoom({
        enabled: true,
        status: "WAITING",
        position: 3,
        waiting: 4,
        shopping: 2,
        capacity: 2,
        windowMinutes: 1,
        admittedUntil: null,
        serverTime: "2026-11-18T00:00:00Z",
      }),
    ).toMatchObject({ position: 3, waiting: 4, admittedUntil: null });
  });
});
