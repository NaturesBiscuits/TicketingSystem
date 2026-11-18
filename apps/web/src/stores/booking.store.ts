"use client";
import { create } from "zustand";

export const MAX_SEATS = 8;
interface BookingState {
  eventId: string | null;
  selectedSeatIds: string[];
  /**
   * Seats that were in the selection but got taken by someone else before
   * this fan reserved them. Shown once, with nearby alternatives.
   */
  lostSeatIds: string[];
  toggleSeat: (eventId: string, seatId: string) => void;
  addSeats: (eventId: string, seatIds: string[]) => void;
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
      const ids = state.eventId === eventId ? state.selectedSeatIds : [];
      return {
        eventId,
        lostSeatIds: state.eventId === eventId ? state.lostSeatIds : [],
        selectedSeatIds: ids.includes(seatId)
          ? ids.filter((id) => id !== seatId)
          : ids.length < MAX_SEATS
            ? [...ids, seatId]
            : ids,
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
