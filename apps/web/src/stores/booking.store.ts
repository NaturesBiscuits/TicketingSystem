"use client";
import { create } from "zustand";
import { MAX_SEATS } from "@/constants/booking";

export { MAX_SEATS };
interface BookingState {
  eventId: string | null;
  selectedSeatIds: string[];
  /**
   * Seats that were in the selection but got taken by someone else before
   * this fan reserved them. Until they are replaced or dismissed, the fan is
   * asked how to keep their group together before anything is held.
   */
  lostSeatIds: string[];
  toggleSeat: (eventId: string, seatId: string) => void;
  addSeats: (eventId: string, seatIds: string[]) => void;
  /** Swap the whole selection (a group plan the fan chose). */
  replaceSelection: (eventId: string, seatIds: string[]) => void;
  reconcile: (eventId: string, availableIds: string[]) => void;
  dismissLost: () => void;
  clear: () => void;
}
export const useBookingStore = create<BookingState>((set) => ({
  eventId: null,
  selectedSeatIds: [],
  lostSeatIds: [],
  toggleSeat: (eventId, seatId) =>
    set((state) => {
      const same = state.eventId === eventId;
      const ids = same ? state.selectedSeatIds : [];
      const lost = same ? state.lostSeatIds : [];
      if (ids.includes(seatId))
        return {
          eventId,
          lostSeatIds: lost,
          selectedSeatIds: ids.filter((id) => id !== seatId),
        };
      if (ids.length >= MAX_SEATS) return state;
      // A seat picked by hand after a loss replaces one of the lost seats.
      return {
        eventId,
        lostSeatIds: lost.slice(1),
        selectedSeatIds: [...ids, seatId],
      };
    }),
  addSeats: (eventId, seatIds) =>
    set((state) => {
      const ids = state.eventId === eventId ? state.selectedSeatIds : [];
      const next = [...ids];
      for (const id of seatIds)
        if (!next.includes(id) && next.length < MAX_SEATS) next.push(id);
      return { eventId, selectedSeatIds: next, lostSeatIds: [] };
    }),
  replaceSelection: (eventId, seatIds) =>
    set({
      eventId,
      selectedSeatIds: [...new Set(seatIds)].slice(0, MAX_SEATS),
      lostSeatIds: [],
    }),
  reconcile: (eventId, availableIds) =>
    set((state) => {
      if (state.eventId !== eventId) return state;
      const available = new Set(availableIds);
      const lost = state.selectedSeatIds.filter((id) => !available.has(id));
      if (!lost.length) return state;
      return {
        selectedSeatIds: state.selectedSeatIds.filter((id) =>
          available.has(id),
        ),
        lostSeatIds: [...new Set([...state.lostSeatIds, ...lost])],
      };
    }),
  dismissLost: () => set({ lostSeatIds: [] }),
  clear: () => set({ eventId: null, selectedSeatIds: [], lostSeatIds: [] }),
}));
