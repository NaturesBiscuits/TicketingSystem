"use client";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { RegroupChoice, SeatLayout } from "../lib/group-seating";
import { MiniMapLegend, VenueMiniMap } from "./venue-mini-map";

/**
 * The options after seats were taken, next to the whole venue: picking an
 * option shows exactly where those seats are, which seats were taken from the
 * fan, and what else is still free. Used by the booking pop-up and the lab.
 */
export function RegroupPanel({
  layout,
  choices,
  lostIds,
  selectedKey,
  onSelect,
  name,
  marker,
}: {
  layout: SeatLayout;
  choices: RegroupChoice[];
  lostIds: string[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  /** Radio group name (unique per page). */
  name: string;
  /** Extra tag next to a choice's title (the lab marks the one a fan took). */
  marker?: (choice: RegroupChoice) => ReactNode;
}) {
  const current =
    choices.find((c) => c.key === selectedKey) ??
    choices.find((c) => c.recommended) ??
    choices[0];
  const chosen = new Set(current?.plan.seats.map((s) => s.seatId));
  const lost = new Set(lostIds);
  return (
    <div className="regroup">
      <fieldset className="regroup-choices">
        <legend className="sr-only">Seating options</legend>
        {choices.map((choice) => (
          <label
            key={choice.key}
            className={cn(
              "regroup-choice",
              current?.key === choice.key && "active",
            )}
          >
            <input
              type="radio"
              name={name}
              value={choice.key}
              checked={current?.key === choice.key}
              onChange={() => onSelect(choice.key)}
            />
            <span className="regroup-choice-body">
              <span className="regroup-choice-title">
                {choice.title}
                {choice.recommended && (
                  <span className="badge regroup-badge">Best match</span>
                )}
                {marker?.(choice)}
              </span>
              <span className="regroup-choice-seats">{choice.seatsText}</span>
              <span className="regroup-choice-note">{choice.note}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {current && (
        <figure className="regroup-map">
          <figcaption>How it would look</figcaption>
          <VenueMiniMap
            layout={layout}
            title={`${current.title}: ${current.seatsText}`}
            mark={(cell) =>
              chosen.has(cell.seat.seatId)
                ? "chosen"
                : lost.has(cell.seat.seatId)
                  ? "lost"
                  : cell.seat.status === "AVAILABLE"
                    ? "free"
                    : "taken"
            }
          />
          <MiniMapLegend
            items={[
              { mark: "chosen", label: "Your seats" },
              ...(lost.size
                ? [{ mark: "lost", label: "Just taken from you" }]
                : []),
              { mark: "taken", label: "Taken" },
              { mark: "free", label: "Free" },
            ]}
          />
        </figure>
      )}
    </div>
  );
}
