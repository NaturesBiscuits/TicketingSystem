"use client";
import { cn, money } from "@/lib/utils";
import type { EventSeat } from "@/types/domain";
export function Seat({
  seat,
  selected,
  onToggle,
  readOnly = false,
}: {
  seat: EventSeat;
  selected: boolean;
  onToggle: (seatId: string) => void;
  readOnly?: boolean;
}) {
  const label = `${seat.sectionName}, row ${seat.seat.row}, seat ${seat.seat.number}, ${money(seat.price)}, ${selected ? "selected" : seat.status.toLowerCase()}`;
  if (readOnly)
    return (
      <span
        title={label}
        className={cn("seat", `seat-${seat.status.toLowerCase()}`)}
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
