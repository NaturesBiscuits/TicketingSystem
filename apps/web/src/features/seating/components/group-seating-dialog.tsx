"use client";
import { Fragment, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { ArrowRight, Users } from "lucide-react";
import type { EventSeat, Venue } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  buildLayout,
  planRegroup,
  seatRanges,
  type RegroupChoiceId,
  type SeatLayout,
} from "../lib/group-seating";

const nobody: Record<string, number> = {};

/**
 * Asked before anything is held when some of a group's seats were taken by
 * another fan: keep the seats they still have and add the closest ones, move
 * the whole group to seats together, or carry on with fewer. The options are
 * recomputed live from the seat map, so they never offer a seat that has
 * just gone.
 */
export function GroupSeatingDialog({
  open,
  onOpenChange,
  venue,
  seats,
  lostSeatIds,
  keptSeatIds,
  othersSelecting = nobody,
  holding = false,
  onHold,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  venue: Venue;
  seats: EventSeat[];
  lostSeatIds: string[];
  keptSeatIds: string[];
  othersSelecting?: Record<string, number>;
  holding?: boolean;
  /** Hold these seats (the chosen option). */
  onHold: (seatIds: string[], choice: RegroupChoiceId) => void;
}) {
  const layout = useMemo(() => buildLayout(venue, seats), [venue, seats]);
  const regroup = useMemo(
    () =>
      planRegroup(layout, {
        lostIds: lostSeatIds,
        keptIds: keptSeatIds,
        contested: othersSelecting,
      }),
    [layout, lostSeatIds, keptSeatIds, othersSelecting],
  );
  const [picked, setPicked] = useState<RegroupChoiceId | null>(null);
  const { choices, lost, wanted, short } = regroup;
  const current =
    choices.find((c) => c.id === picked) ??
    choices.find((c) => c.recommended) ??
    choices[0];
  const holdCount = current?.plan.seats.length ?? 0;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setPicked(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="dialog-content group-dialog">
        <p className="eyebrow">SOMEONE GOT THERE FIRST.</p>
        <DialogTitle asChild>
          <h2>
            {wanted > 1 ? "KEEP YOUR GROUP TOGETHER." : "PICK ANOTHER SEAT."}
          </h2>
        </DialogTitle>
        <DialogDescription>
          {lost.length > 0 && (
            <>
              <strong>{seatRanges(lost)}</strong>{" "}
              {lost.length === 1 ? "was" : "were"} just taken by another
              fan.{" "}
            </>
          )}
          {wanted > 1
            ? `You were booking ${wanted} seats, and nothing has been held yet. `
            : "Nothing has been held yet. "}
          Choose how to continue:
        </DialogDescription>
        {short > 0 && (
          <p className="group-dialog-short" role="note">
            Only {wanted - short}{" "}
            {wanted - short === 1 ? "seat is" : "seats are"} left for this
            event, so your group would be {short} short.
          </p>
        )}
        {choices.length > 0 ? (
          <fieldset className="group-choices">
            <legend className="sr-only">Seating options</legend>
            {choices.map((choice) => (
              <label
                key={choice.id}
                className={cn(
                  "group-choice",
                  current?.id === choice.id && "active",
                )}
              >
                <input
                  type="radio"
                  name="group-choice"
                  value={choice.id}
                  checked={current?.id === choice.id}
                  onChange={() => setPicked(choice.id)}
                />
                <span className="group-choice-body">
                  <span className="group-choice-title">
                    {choice.title}
                    {choice.recommended && (
                      <span className="badge group-choice-badge">
                        Best match
                      </span>
                    )}
                  </span>
                  <span className="group-choice-seats">{choice.seatsText}</span>
                  <span className="group-choice-note">{choice.note}</span>
                </span>
                <PlanPreview
                  layout={layout}
                  seatIds={choice.plan.seats.map((s) => s.seatId)}
                  lostIds={lostSeatIds}
                />
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="group-dialog-short" role="note">
            Every seat for this event is taken right now.
          </p>
        )}
        <div className="booking-dialog-actions group-dialog-actions">
          <Button
            disabled={!current || holding}
            onClick={() =>
              current &&
              onHold(
                current.plan.seats.map((s) => s.seatId),
                current.id,
              )
            }
          >
            {holding
              ? "Requesting hold…"
              : `Hold ${holdCount} ${holdCount === 1 ? "seat" : "seats"}`}
            <ArrowRight size={18} />
          </Button>
          <DialogClose asChild>
            <Button variant="ghost">I’ll pick on the map</Button>
          </DialogClose>
        </div>
        <p className="fine-print">
          <Users size={14} aria-hidden="true" /> Options update live as seats
          change. If another fan takes one of these first, nothing is held and
          you’ll get fresh options.
        </p>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A small slice of the seat map: the rows an option uses, cropped to its
 * seats with two either side. Decorative; the option's text says the same.
 */
export function PlanPreview({
  layout,
  seatIds,
  lostIds = [],
}: {
  layout: SeatLayout;
  seatIds: string[];
  lostIds?: string[];
}) {
  const chosen = new Set(seatIds);
  const lost = new Set(lostIds);
  const cells = seatIds
    .map((id) => layout.cells.get(id))
    .filter((c) => c !== undefined);
  if (!cells.length) return null;
  const rows = layout.rows.filter((r) =>
    r.cells.some((c) => chosen.has(c.seat.seatId)),
  );
  const minX = Math.min(...cells.map((c) => c.x)) - 2;
  const maxX = Math.max(...cells.map((c) => c.x)) + 2;
  // Half-seat grid columns, so rows of different widths line up as drawn.
  const columns = Math.round((maxX - minX) * 2) + 2;
  return (
    <span className="plan-preview" aria-hidden="true">
      {rows.map((row, i) => (
        <Fragment key={row.key}>
          {i > 0 && row.y - rows[i - 1].y > 1 && (
            <span className="plan-preview-gap">⋯</span>
          )}
          <span className="plan-preview-row">
            <span className="plan-preview-label">{row.label}</span>
            <span
              className="plan-preview-seats"
              style={{ "--columns": columns } as CSSProperties}
            >
              {row.cells
                .filter((c) => c.x >= minX && c.x <= maxX)
                .map((c) => (
                  <i
                    key={c.seat.seatId}
                    style={{
                      gridColumn: `${Math.round((c.x - minX) * 2) + 1} / span 2`,
                    }}
                    className={cn(
                      chosen.has(c.seat.seatId)
                        ? "pv-chosen"
                        : lost.has(c.seat.seatId)
                          ? "pv-lost"
                          : c.seat.status === "AVAILABLE"
                            ? "pv-free"
                            : "pv-taken",
                    )}
                  />
                ))}
            </span>
          </span>
        </Fragment>
      ))}
    </span>
  );
}
