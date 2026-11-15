"use client";
import { create } from "zustand";

interface BookingState {
  eventId: string | null;
  selectedSeatIds: string[];
  toggleSeat: (eventId: string, seatId: string) => void;
  reconcile: (eventId: string, availableIds: string[]) => void;
  clear: () => void;
}
export const useBookingStore = create<BookingState>((set) => ({
  eventId: null,
  selectedSeatIds: [],
  toggleSeat: (eventId, seatId) =>
    set((state) => {
      const ids = state.eventId === eventId ? state.selectedSeatIds : [];
      return {
        eventId,
        selectedSeatIds: ids.includes(seatId)
          ? ids.filter((id) => id !== seatId)
          : ids.length < 8
            ? [...ids, seatId]
            : ids,
      };
    }),
  reconcile: (eventId, availableIds) =>
    set((state) => {
      if (state.eventId !== eventId) return state;
      const selectedSeatIds = state.selectedSeatIds.filter((id) =>
        availableIds.includes(id),
      );
      return selectedSeatIds.length === state.selectedSeatIds.length
        ? state
        : { selectedSeatIds };
    }),
  clear: () => set({ eventId: null, selectedSeatIds: [] }),
}));
