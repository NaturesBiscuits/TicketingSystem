"use client";
import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { EventSeat, Venue } from "@/types/domain";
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
} from "../lib/group-seating";
import { RegroupPanel } from "./regroup-panel";

const nobody: Record<string, number> = {};

/**
 * Asked before anything is held when some of a fan's seats were taken by
 * another fan: keep the seats they still have and add the closest ones, move
 * the whole group to seats together, or just buy the seats still available.
 * Each option is shown on the whole seat map, and the options are recomputed
 * live, so they never offer a seat that has just gone.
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
  const [picked, setPicked] = useState<string | null>(null);
  const { choices, lost, wanted, short } = regroup;
  const current =
    choices.find((c) => c.key === picked) ??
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
          Pick an option to see it on the map:
        </DialogDescription>
        {short > 0 && (
          <p className="group-dialog-short" role="note">
            Only {wanted - short}{" "}
            {wanted - short === 1 ? "seat is" : "seats are"} left for this
            event, so your group would be {short} short.
          </p>
        )}
        {choices.length > 0 ? (
          <RegroupPanel
            layout={layout}
            choices={choices}
            lostIds={lostSeatIds}
            selectedKey={current?.key ?? null}
            onSelect={setPicked}
            name="group-choice"
          />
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
          Options update live as seats change. If another fan takes one of these
          first, nothing is held and you’ll get fresh options.
        </p>
      </DialogContent>
    </Dialog>
  );
}
