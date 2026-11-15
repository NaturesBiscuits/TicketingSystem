import type { SeatsService } from "./contracts";
import { eventSeats } from "./mocks/selectors";
import { getState, latency } from "./mocks/state";
export const seatsService: SeatsService = {
  async getEventSeats(eventId) {
    await latency();
    return eventSeats(getState(), eventId);
  },
};
