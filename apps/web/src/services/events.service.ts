import type { EventsService } from "./contracts";
import { APIError } from "./errors";
import { filterEvents } from "./mocks/event-filtering";
import { eventListing } from "./mocks/selectors";
import { getState, latency, uid, writeState } from "./mocks/state";

export const eventsService: EventsService = {
  async getEvents(filters) {
    await latency();
    const s = getState();
    return filterEvents(
      s.events.map((e) => eventListing(s, e)),
      filters,
    );
  },
  async getEventById(id) {
    await latency();
    const s = getState();
    const event = s.events.find((e) => e.id === id);
    if (!event)
      throw new APIError("NOT_FOUND", "This event could not be found.");
    return eventListing(s, event);
  },
  async getOrganizerEvents() {
    await latency();
    const s = getState();
    return s.events
      .filter((e) => e.organizerId === "organizer-demo")
      .map((e) => eventListing(s, e));
  },
  async saveEvent(input, id) {
    await latency();
    const s = getState();
    if (
      !input.title.trim() ||
      !s.venues.some((v) => v.id === input.venueId) ||
      !Number.isFinite(Date.parse(input.startsAt)) ||
      Date.parse(input.startsAt) <= Date.now() ||
      Object.values(input.sectionPrices).some(
        (p) => !Number.isSafeInteger(p) || p < 0,
      )
    )
      throw new APIError(
        "INVALID_REQUEST",
        "Enter a future event date, a valid venue, and valid ticket prices.",
      );
    const existing = s.events.find((e) => e.id === id);
    if (id && !existing) throw new APIError("NOT_FOUND", "Event not found.");
    if (
      existing &&
      existing.venueId !== input.venueId &&
      s.reservations.some(
        (r) =>
          r.eventId === id &&
          (r.status === "ACTIVE" || r.status === "CONFIRMED"),
      )
    )
      throw new APIError(
        "INVALID_REQUEST",
        "An event with reserved or sold seats cannot change venues.",
      );
    const event = {
      ...input,
      id: id ?? uid("event"),
      organizerId: "organizer-demo",
    };
    s.events = id
      ? s.events.map((e) => (e.id === id ? event : e))
      : [...s.events, event];
    writeState(s);
    return eventListing(s, event);
  },
};
