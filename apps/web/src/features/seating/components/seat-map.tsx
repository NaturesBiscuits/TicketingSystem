"use client";
import type { CSSProperties } from "react";
import type { EventSeat, Venue } from "@/types/domain";
import { money } from "@/lib/utils";
import { Seat } from "./seat";
import { SeatLegend } from "./seat-legend";
export function SeatMap({
  venue,
  seats,
  selectedSeatIds = [],
  onToggle = () => {},
  readOnly = false,
  othersSelecting = {},
  ownedSeatIds = [],
}: {
  venue: Venue;
  seats: EventSeat[];
  selectedSeatIds?: string[];
  onToggle?: (id: string) => void;
  readOnly?: boolean;
  /** seatId -> other fans who have it selected right now (live presence). */
  othersSelecting?: Record<string, number>;
  /** Seats the signed-in fan already holds tickets for. */
  ownedSeatIds?: string[];
}) {
  // The widest row sets one seat size for the whole map, so narrow screens can
  // scale every seat to fit instead of scrolling sideways (see globals.css).
  const widestRow = Math.max(
    1,
    ...venue.sections.flatMap((section) =>
      section.rows.map(
        (row) =>
          seats.filter(
            (s) => s.seat.sectionId === section.id && s.seat.row === row,
          ).length,
      ),
    ),
  );
  return (
    <div className="seat-map">
      <SeatLegend
        live={!readOnly}
        owned={seats.some(
          (s) => s.status === "SOLD" && ownedSeatIds.includes(s.seatId),
        )}
      />
      <p className="seat-map-hint">
        {readOnly ? (
          "Seating preview"
        ) : (
          <>
            Choose your seats.
            <span className="keyboard-hint">
              {" "}
              Use Tab to move and Enter or Space to select.
            </span>
          </>
        )}
      </p>
      <div
        className="seat-map-scroll"
        tabIndex={0}
        role="region"
        aria-label={`${venue.name} seating map`}
      >
        <div
          className="seat-map-inner"
          style={{ "--seats-per-row": widestRow } as CSSProperties}
        >
          <div className="stage">STAGE / FRONT</div>
          {venue.sections.map((section) => (
            <section
              className="seat-section"
              key={section.id}
              aria-label={section.name}
            >
              <div className="seat-section-heading">
                <h3>{section.name}</h3>
                <span>
                  {money(
                    seats.find((s) => s.seat.sectionId === section.id)?.price ??
                      section.defaultPrice,
                  )}
                </span>
              </div>
              {section.rows.map((row) => (
                <div key={row} className="seat-row">
                  <span className="row-label" aria-hidden="true">
                    {row}
                  </span>
                  <div className="seat-row-seats">
                    {seats
                      .filter(
                        (s) =>
                          s.seat.sectionId === section.id && s.seat.row === row,
                      )
                      .sort((a, b) => a.seat.number - b.seat.number)
                      .map((seat) => (
                        <Seat
                          key={seat.id}
                          seat={seat}
                          selected={selectedSeatIds.includes(seat.seatId)}
                          onToggle={onToggle}
                          readOnly={readOnly}
                          watchers={othersSelecting[seat.seatId] ?? 0}
                          owned={ownedSeatIds.includes(seat.seatId)}
                        />
                      ))}
                  </div>
                  <span className="row-label" aria-hidden="true">
                    {row}
                  </span>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
