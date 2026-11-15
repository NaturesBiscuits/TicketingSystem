import type {
  AvailabilityUpdate,
  SeatAvailabilitySubscription,
} from "@/types/domain";
import { MOCK_CHANGE_EVENT, MOCK_STORAGE_KEY } from "./mocks/state";

// Every notification invalidates the snapshot, including reconnection. A future
// Supabase adapter can emit precise types without making deltas authoritative.
export const availabilityService: SeatAvailabilitySubscription = {
  subscribe(eventId, onUpdate) {
    if (typeof window === "undefined") return () => {};
    const changed = (event: Event) => {
      const update = (event as CustomEvent<AvailabilityUpdate | undefined>)
        .detail;
      if (!update) onUpdate({ type: "SNAPSHOT_CHANGED", eventId });
      else if (update.eventId === eventId) onUpdate(update);
    };
    const storage = (event: StorageEvent) => {
      if (event.key === MOCK_STORAGE_KEY || event.key === null)
        onUpdate({ type: "SNAPSHOT_CHANGED", eventId });
    };
    const reconnect = () => onUpdate({ type: "RECONNECTED", eventId });
    window.addEventListener(MOCK_CHANGE_EVENT, changed);
    window.addEventListener("storage", storage);
    window.addEventListener("online", reconnect);
    return () => {
      window.removeEventListener(MOCK_CHANGE_EVENT, changed);
      window.removeEventListener("storage", storage);
      window.removeEventListener("online", reconnect);
    };
  },
};
