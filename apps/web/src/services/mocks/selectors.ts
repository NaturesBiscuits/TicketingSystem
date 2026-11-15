import type { Event, EventListing, EventSeat } from "@/types/domain";
import { APIError } from "@/services/errors";
import { physicalSeats } from "./seed";
import type { MockState } from "./state";

export function eventListing(state: MockState, event: Event): EventListing {
  const venue = state.venues.find((v) => v.id === event.venueId);
  if (!venue) throw new APIError("NOT_FOUND", "Venue not found.");
  const prices = venue.sections.map(
    (s) => event.sectionPrices[s.id] ?? s.defaultPrice,
  );
  return {
    ...event,
    venue,
    minPrice: Math.min(...prices),
    maxPrice: Math.max(...prices),
  };
}
export function eventSeats(state: MockState, eventId: string): EventSeat[] {
  const event = state.events.find((e) => e.id === eventId);
  if (!event) throw new APIError("NOT_FOUND", "This event could not be found.");
  const venue = state.venues.find((v) => v.id === event.venueId)!;
  return physicalSeats(venue).map((seat, index) => {
    const section = venue.sections.find((s) => s.id === seat.sectionId)!;
    const held = state.reservations.some(
      (r) =>
        r.eventId === eventId &&
        r.status === "ACTIVE" &&
        r.seatIds.includes(seat.id),
    );
    const sold =
      state.reservations.some(
        (r) =>
          r.eventId === eventId &&
          r.status === "CONFIRMED" &&
          r.seatIds.includes(seat.id),
      ) ||
      state.tickets.some(
        (t) =>
          t.eventId === eventId &&
          t.seat.seatId === seat.id &&
          t.status !== "CANCELLED",
      ) ||
      index % 19 === 7;
    return {
      id: `${eventId}:${seat.id}`,
      eventId,
      seatId: seat.id,
      seat,
      sectionName: section.name,
      price: event.sectionPrices[section.id] ?? section.defaultPrice,
      status: sold ? "SOLD" : held || index % 23 === 12 ? "HELD" : "AVAILABLE",
    };
  });
}
