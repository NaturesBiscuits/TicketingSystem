"use client";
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
}: {
  venue: Venue;
  seats: EventSeat[];
  selectedSeatIds?: string[];
  onToggle?: (id: string) => void;
  readOnly?: boolean;
  /** seatId -> other fans who have it selected right now (live presence). */
  othersSelecting?: Record<string, number>;
}) {
  return (
    <div className="seat-map">
      <SeatLegend live={!readOnly} />
      <p className="seat-map-hint">
        {readOnly
          ? "Seating preview"
          : "Choose your seats. Use Tab to move and Enter or Space to select."}
      </p>
      <div
        className="seat-map-scroll"
        tabIndex={0}
        role="region"
        aria-label={`${venue.name} seating map`}
      >
        <div className="seat-map-inner">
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
