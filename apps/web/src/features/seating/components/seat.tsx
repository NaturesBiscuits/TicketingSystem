"use client";
import { cn, money } from "@/lib/utils";
import type { EventSeat } from "@/types/domain";
export function Seat({
  seat,
  selected,
  onToggle,
  readOnly = false,
  watchers = 0,
  owned = false,
}: {
  seat: EventSeat;
  selected: boolean;
  onToggle: (seatId: string) => void;
  readOnly?: boolean;
  /** Other fans who have this seat selected right now. */
  watchers?: number;
  /** The signed-in fan holds a ticket for this seat. */
  owned?: boolean;
}) {
  const contested = watchers > 0 && seat.status === "AVAILABLE";
  const yours = owned && seat.status === "SOLD";
  const label = `${seat.sectionName}, row ${seat.seat.row}, seat ${seat.seat.number}, ${money(seat.price)}, ${selected ? "selected" : seat.status.toLowerCase()}${yours ? ", your ticket" : ""}${contested ? `, ${watchers === 1 ? "another fan has" : `${watchers} other fans have`} it selected` : ""}`;
  if (readOnly)
    return (
      <span
        title={label}
        className={cn(
          "seat",
          `seat-${seat.status.toLowerCase()}`,
          contested && "seat-contested",
          yours && "seat-owned",
        )}
      >
        {seat.seat.number}
      </span>
    );
  return (
    <button
      type="button"
      className={cn(
        "seat",
        `seat-${seat.status.toLowerCase()}`,
        selected && "seat-selected",
        contested && "seat-contested",
        yours && "seat-owned",
      )}
      aria-label={label}
      aria-pressed={selected}
      disabled={seat.status !== "AVAILABLE"}
      title={label}
      onClick={() => onToggle(seat.seatId)}
    >
      {seat.seat.number}
    </button>
  );
}
