"use client";
import { ArrowRight, X, Zap } from "lucide-react";
import type { EventSeat } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { seatLabel, suggestAlternatives } from "../lib/alternatives";

/**
 * Shown when seats this fan had selected were taken by someone else first.
 * Names the lost seats and offers the nearest free ones in one click.
 */
export function SeatConflictNotice({
  seats,
  lostSeatIds,
  keptSeatIds,
  onAccept,
  onDismiss,
}: {
  seats: EventSeat[];
  lostSeatIds: string[];
  keptSeatIds: string[];
  onAccept: (seatIds: string[]) => void;
  onDismiss: () => void;
}) {
  const lost = lostSeatIds
    .map((id) => seats.find((s) => s.seatId === id))
    .filter((s): s is EventSeat => !!s);
  const alternatives = suggestAlternatives(seats, lostSeatIds, keptSeatIds);
  if (!lost.length) return null;
  return (
    <div className="seat-conflict" role="status">
      <div className="seat-conflict-heading">
        <Zap size={18} aria-hidden="true" />
        <p>
          <strong>
            {lost.map(seatLabel).join(", ")}{" "}
            {lost.length === 1 ? "was" : "were"} just taken
          </strong>{" "}
          by another fan, so we took {lost.length === 1 ? "it" : "them"} out of
          your selection.
        </p>
        <button
          type="button"
          className="seat-conflict-close"
          aria-label="Dismiss"
          onClick={onDismiss}
        >
          <X size={16} />
        </button>
      </div>
      {alternatives.length > 0 ? (
        <>
          <p className="fine-print">
            Closest free {alternatives.length === 1 ? "seat" : "seats"}:{" "}
            {alternatives.map(seatLabel).join(", ")}
          </p>
          <Button
            size="sm"
            onClick={() => onAccept(alternatives.map((s) => s.seatId))}
          >
            Take {alternatives.length === 1 ? "it" : "them"} instead
            <ArrowRight size={16} />
          </Button>
        </>
      ) : (
        <p className="fine-print">No free seats nearby. Try another section.</p>
      )}
    </div>
  );
}
