import type { VenuesService } from "./contracts";
import { APIError } from "./errors";
import { getState, latency, uid, writeState } from "./mocks/state";
export const venuesService: VenuesService = {
  async getVenues() {
    await latency();
    return getState().venues;
  },
  async getOrganizerVenues() {
    await latency();
    return getState().venues;
  },
  async saveVenue(input, id) {
    await latency();
    const s = getState();
    if (
      !input.name.trim() ||
      !input.city.trim() ||
      !input.sections.length ||
      input.sections.some(
        (section) =>
          !section.name.trim() ||
          !section.rows.length ||
          section.rows.length > 10 ||
          section.seatsPerRow < 1 ||
          section.seatsPerRow > 16 ||
          !Number.isSafeInteger(section.defaultPrice) ||
          section.defaultPrice < 0,
      )
    )
      throw new APIError(
        "INVALID_REQUEST",
        "Check the venue name and seating configuration.",
      );
    if (id && !s.venues.some((v) => v.id === id))
      throw new APIError("NOT_FOUND", "Venue not found.");
    if (
      id &&
      s.reservations.some(
        (r) =>
          (r.status === "ACTIVE" || r.status === "CONFIRMED") &&
          s.events.some((e) => e.id === r.eventId && e.venueId === id),
      )
    )
      throw new APIError(
        "INVALID_REQUEST",
        "This venue has held or sold seats. Create a new configuration to preserve existing bookings.",
      );
    const venue = { ...input, id: id ?? uid("venue") };
    s.venues = id
      ? s.venues.map((v) => (v.id === id ? venue : v))
      : [...s.venues, venue];
    writeState(s);
    return venue;
  },
};
