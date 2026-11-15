import type {
  EventFilters,
  EventListing,
  PaginatedResponse,
} from "@/types/domain";

import { defaultEventFilters as defaultFilters } from "@/constants/events";
export function filterEvents(
  events: EventListing[],
  input: Partial<EventFilters> = {},
): PaginatedResponse<EventListing> {
  const f = { ...defaultFilters, ...input };
  const dateOnly = (iso: string) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  const filtered = events.filter(
    (e) =>
      e.status === "PUBLISHED" &&
      Date.parse(e.startsAt) >= Date.now() &&
      e.title.toLowerCase().includes(f.search.trim().toLowerCase()) &&
      (f.category === "All" || e.category === f.category) &&
      (!f.location || e.venue.city === f.location) &&
      (!f.from || dateOnly(e.startsAt) >= f.from) &&
      (!f.to || dateOnly(e.startsAt) <= f.to),
  );
  filtered.sort((a, b) =>
    f.sort === "date"
      ? Date.parse(a.startsAt) - Date.parse(b.startsAt)
      : f.sort === "price-asc"
        ? a.minPrice - b.minPrice
        : b.minPrice - a.minPrice,
  );
  const page = Math.max(1, f.page),
    pageSize = Math.min(100, Math.max(1, f.pageSize));
  return {
    data: filtered.slice((page - 1) * pageSize, page * pageSize),
    total: filtered.length,
    page,
    pageSize,
    hasMore: page * pageSize < filtered.length,
  };
}
