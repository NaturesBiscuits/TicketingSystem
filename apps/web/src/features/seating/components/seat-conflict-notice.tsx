"use client";
import { ArrowRight, X, Zap } from "lucide-react";
import type { EventSeat } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { seatRanges } from "../lib/group-seating";

/**
 * Shown when seats this fan had selected were taken by someone else first.
 * Names the lost seats, says what is left of the group, and opens the group
 * seating options. Dismissing it means carrying on with fewer seats.
 */
export function SeatConflictNotice({
  seats,
  lostSeatIds,
  keptSeatIds,
  onReview,
  onDismiss,
}: {
  seats: EventSeat[];
  lostSeatIds: string[];
  keptSeatIds: string[];
  onReview: () => void;
  onDismiss: () => void;
}) {
  const lost = lostSeatIds
    .map((id) => seats.find((s) => s.seatId === id))
    .filter((s): s is EventSeat => !!s);
  if (!lost.length) return null;
  const wanted = lost.length + keptSeatIds.length;
  return (
    <div className="seat-conflict" role="status">
      <div className="seat-conflict-heading">
        <Zap size={18} aria-hidden="true" />
        <p>
          <strong>
            {seatRanges(lost)} {lost.length === 1 ? "was" : "were"} just taken
          </strong>{" "}
          by another fan.{" "}
          {keptSeatIds.length
            ? `You still have ${keptSeatIds.length} of your ${wanted} seats.`
            : wanted > 1
              ? "None of your seats are left."
              : ""}{" "}
          Nothing has been held yet.
        </p>
        <button
          type="button"
          className="seat-conflict-close"
          aria-label="Dismiss and keep the seats I have"
          onClick={onDismiss}
        >
          <X size={16} />
        </button>
      </div>
      <Button size="sm" onClick={onReview}>
        {wanted > 1 ? "Keep my group together" : "Find me another seat"}
        <ArrowRight size={16} />
      </Button>
    </div>
  );
}
