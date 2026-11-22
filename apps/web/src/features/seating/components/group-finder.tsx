"use client";
import { useState } from "react";
import { Minus, Plus, Shuffle, Sparkles } from "lucide-react";
import type { EventSeat, Venue } from "@/types/domain";
import { money } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { MAX_SEATS } from "@/stores/booking.store";
import {
  buildLayout,
  describePlan,
  findGroupPlans,
  planKey,
  seatRanges,
  type SeatPlan,
} from "../lib/group-seating";

const nobody: Record<string, number> = {};

/**
 * "Seats together for N": picks the best free seats for a party (side by
 * side if any row has room, else one row behind the other, else as close as
 * possible) and selects them on the map. "Try another" walks through other
 * options that share no seat with the ones already shown.
 */
export function GroupFinder({
  venue,
  seats,
  selectedSeatIds,
  othersSelecting = nobody,
  disabled = false,
  onPick,
}: {
  venue: Venue;
  seats: EventSeat[];
  selectedSeatIds: string[];
  othersSelecting?: Record<string, number>;
  disabled?: boolean;
  onPick: (seatIds: string[]) => void;
}) {
  const [size, setSize] = useState(() =>
    Math.max(2, Math.min(MAX_SEATS, selectedSeatIds.length)),
  );
  const [sectionId, setSectionId] = useState("");
  const [shown, setShown] = useState<{ plan: SeatPlan; keys: string[] }>();
  const [none, setNone] = useState(false);

  const find = (again: boolean) => {
    const plans = findGroupPlans(buildLayout(venue, seats), {
      size,
      sectionId: sectionId || undefined,
      contested: othersSelecting,
      limit: 12,
      distinct: true,
    });
    const seen = again && shown ? shown.keys : [];
    const fresh = plans.find((p) => !seen.includes(planKey(p.seats)));
    // Seen them all: start the round again from the best one.
    const next = fresh ?? plans[0];
    setNone(!next);
    if (!next) {
      setShown(undefined);
      return;
    }
    setShown({
      plan: next,
      keys: [...(fresh ? seen : []), planKey(next.seats)],
    });
    onPick(next.seats.map((s) => s.seatId));
  };
  const changeSize = (next: number) => {
    setSize(Math.max(1, Math.min(MAX_SEATS, next)));
    setShown(undefined);
    setNone(false);
  };
  // Only describe the plan while it is still what the fan has selected.
  const active =
    shown && planKey(shown.plan.seats) === [...selectedSeatIds].sort().join(",")
      ? shown.plan
      : undefined;
  const section = venue.sections.find((s) => s.id === sectionId);
  const price = (id: string) =>
    seats.find((s) => s.seat.sectionId === id)?.price ??
    venue.sections.find((s) => s.id === id)?.defaultPrice ??
    0;

  return (
    <div className="group-finder">
      <div className="group-finder-controls">
        <span className="group-finder-label" id="group-finder-label">
          Seats together for
        </span>
        <div
          className="group-stepper"
          role="group"
          aria-labelledby="group-finder-label"
        >
          <button
            type="button"
            aria-label="Fewer people"
            disabled={disabled || size <= 1}
            onClick={() => changeSize(size - 1)}
          >
            <Minus size={14} />
          </button>
          <output aria-live="polite" aria-label="People in your group">
            {size}
          </output>
          <button
            type="button"
            aria-label="More people"
            disabled={disabled || size >= MAX_SEATS}
            onClick={() => changeSize(size + 1)}
          >
            <Plus size={14} />
          </button>
        </div>
        <select
          aria-label="Section"
          value={sectionId}
          disabled={disabled}
          onChange={(e) => {
            setSectionId(e.target.value);
            setShown(undefined);
            setNone(false);
          }}
        >
          <option value="">Any section</option>
          {venue.sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {money(price(s.id))}
            </option>
          ))}
        </select>
        <Button size="sm" disabled={disabled} onClick={() => find(false)}>
          <Sparkles size={15} />
          Find seats
        </Button>
      </div>
      {active ? (
        <div className="group-finder-result" role="status">
          <p>
            <strong>{describePlan(active)}</strong>
            {active.seats.length < size &&
              ` (only ${active.seats.length} left${section ? ` in ${section.name}` : ""})`}
            <span>{seatRanges(active.seats, { sections: true })}</span>
            <span className="fine-print">
              Selected on the map. Nothing is held until you reserve.
            </span>
          </p>
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => find(true)}
          >
            <Shuffle size={15} />
            Try another
          </Button>
        </div>
      ) : (
        none && (
          <p className="group-finder-result" role="status">
            No free seats{section ? ` in ${section.name}` : ""} right now.
          </p>
        )
      )}
    </div>
  );
}
