"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useEvents, useVenues } from "@/hooks/queries";
import { initialFilters, useUIStore } from "@/stores/ui.store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  EmptyState,
  ErrorState,
  PageSkeleton,
} from "@/components/shared/states";
import { PageHeading } from "@/components/shared/page-heading";
import type { EventFilters } from "@/types/domain";
import { categories } from "@/constants/events";
import { EventCard } from "./event-card";

export function EventDiscovery() {
  const params = useSearchParams();
  const { filters, setFilters, resetFilters } = useUIStore();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (
      params.has("search") ||
      params.has("category") ||
      params.has("location")
    ) {
      const category = params.get("category");
      setFilters({
        ...initialFilters,
        search: params.get("search") ?? "",
        location: params.get("location") ?? "",
        category: categories.includes(category as (typeof categories)[number])
          ? (category as (typeof categories)[number])
          : "All",
      });
    }
    setReady(true);
  }, [params, setFilters]);
  const events = useEvents(filters),
    venues = useVenues();
  const update = (patch: Partial<EventFilters>) =>
    setFilters({ ...patch, page: 1 });
  return (
    <div className="container page">
      <PageHeading
        eyebrow="GO OUT. GET INTO IT."
        title="FIND YOUR NEXT."
        description="Big nights, small rooms, and everything in between."
      />
      <div className="discovery-toolbar">
        <div className="search-field">
          <Search size={20} />
          <label htmlFor="event-search" className="sr-only">
            Search by event name
          </label>
          <Input
            id="event-search"
            placeholder="Search by event name"
            value={filters.search}
            onChange={(e) => update({ search: e.target.value })}
          />
        </div>
        <label className="sort-field">
          Sort by
          <select
            value={filters.sort}
            onChange={(e) =>
              update({ sort: e.target.value as EventFilters["sort"] })
            }
          >
            <option value="date">Soonest first</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
          </select>
        </label>
      </div>
      <div className="category-filters" aria-label="Event categories">
        {["All", ...categories].map((category) => (
          <Button
            key={category}
            variant={filters.category === category ? "default" : "ghost"}
            size="sm"
            aria-pressed={filters.category === category}
            onClick={() =>
              update({ category: category as EventFilters["category"] })
            }
          >
            {category === "All" ? "All events" : category}
          </Button>
        ))}
      </div>
      <div className="discovery-filters">
        <span className="filter-label">
          <SlidersHorizontal size={16} />
          Refine
        </span>
        <label>
          Location
          <select
            value={filters.location}
            onChange={(e) => update({ location: e.target.value })}
          >
            <option value="">Everywhere</option>
            {Array.from(new Set(venues.data?.map((v) => v.city) ?? [])).map(
              (city) => (
                <option key={city}>{city}</option>
              ),
            )}
          </select>
        </label>
        <label>
          From
          <Input
            type="date"
            value={filters.from}
            onChange={(e) => update({ from: e.target.value })}
          />
        </label>
        <label>
          Until
          <Input
            type="date"
            min={filters.from}
            value={filters.to}
            onChange={(e) => update({ to: e.target.value })}
          />
        </label>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            resetFilters();
            window.history.replaceState(null, "", "/events");
          }}
        >
          <X size={15} />
          Reset
        </Button>
      </div>
      {filters.from && filters.to && filters.from > filters.to ? (
        <p className="form-error" role="alert">
          Choose an end date after the start date.
        </p>
      ) : null}
      <p className="results-count" aria-live="polite">
        {events.data
          ? `${events.data.total} events to look forward to`
          : "Finding your next moment…"}
      </p>
      {!ready || events.isPending ? (
        <PageSkeleton cards={6} />
      ) : events.isError ? (
        <ErrorState error={events.error} retry={() => void events.refetch()} />
      ) : !events.data.data.length ? (
        <EmptyState
          title="Nothing on this setlist."
          description="Try another name, category, date, or location."
        />
      ) : (
        <>
          <div className="event-grid">
            {events.data.data.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
          <nav className="pagination" aria-label="Event pages">
            <Button
              variant="outline"
              disabled={filters.page <= 1}
              onClick={() => setFilters({ page: filters.page - 1 })}
            >
              Previous
            </Button>
            <span>
              Page {events.data.page} of{" "}
              {Math.max(1, Math.ceil(events.data.total / events.data.pageSize))}
            </span>
            <Button
              variant="outline"
              disabled={!events.data.hasMore}
              onClick={() => setFilters({ page: filters.page + 1 })}
            >
              Next
            </Button>
          </nav>
        </>
      )}
    </div>
  );
}
