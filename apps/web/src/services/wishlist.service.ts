import type { WishlistService } from "./contracts";
import { APIError } from "./errors";
import { eventListing } from "./mocks/selectors";
import { getState, latency, writeState } from "./mocks/state";

// Demo-mode wishlist, kept in this browser with the rest of the mock data.
export const wishlistService: WishlistService = {
  async getWishlist() {
    await latency();
    const s = getState();
    return (s.wishlist ?? [])
      .map((item) => {
        const event = s.events.find((e) => e.id === item.eventId);
        return event ? { ...item, event: eventListing(s, event) } : null;
      })
      .filter((item) => item !== null)
      .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  },
  async add(eventId) {
    await latency();
    const s = getState();
    if (!s.events.some((e) => e.id === eventId))
      throw new APIError("NOT_FOUND", "This event could not be found.");
    if ((s.wishlist ?? []).some((i) => i.eventId === eventId)) return;
    s.wishlist = [
      ...(s.wishlist ?? []),
      { eventId, savedAt: new Date().toISOString() },
    ];
    writeState(s);
  },
  async remove(eventId) {
    await latency();
    const s = getState();
    s.wishlist = (s.wishlist ?? []).filter((i) => i.eventId !== eventId);
    writeState(s);
  },
};
