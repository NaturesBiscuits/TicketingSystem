"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { EventFilters } from "@/types/domain";
import { defaultEventFilters } from "@/constants/events";

export const initialFilters = defaultEventFilters;
interface UIState {
  filters: EventFilters;
  setFilters: (patch: Partial<EventFilters>) => void;
  resetFilters: () => void;
}
export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      filters: initialFilters,
      setFilters: (patch) =>
        set((state) => ({ filters: { ...state.filters, ...patch } })),
      resetFilters: () => set({ filters: initialFilters }),
    }),
    { name: "ticketing-ui-v1" },
  ),
);
