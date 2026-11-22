"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, DoorOpen, Eye, RefreshCw, Ticket } from "lucide-react";
import type { EventListing } from "@/types/domain";
import { useBookingStore } from "@/stores/booking.store";
import {
  keys,
  useSeatAvailability,
  useTickets,
  useUser,
  useWaitingRoom,
} from "@/hooks/queries";
import { useExclusiveAction } from "@/hooks/use-exclusive-action";
import { dataSource, reservationsService } from "@/services";
import { APIError, isSignedOut } from "@/services/errors";
import { useReservationClock } from "@/features/reservations/hooks/use-reservation-clock";
import { routes } from "@/constants/routes";
import { Button } from "@/components/ui/button";
import {
  ErrorState,
  InlineError,
  PageSkeleton,
} from "@/components/shared/states";
import { ReservationSummary } from "@/features/reservations/components/reservation-summary";
import { SeatMap } from "./seat-map";
import { JoinQueueDialog, SignInToReserveDialog } from "./booking-dialogs";
import { SeatConflictNotice } from "./seat-conflict-notice";
import { GroupSeatingDialog } from "./group-seating-dialog";
import { GroupFinder } from "./group-finder";
import { useSeatPresence } from "../hooks/use-seat-presence";
export function SeatSelection({ event }: { event: EventListing }) {
  const router = useRouter(),
    client = useQueryClient(),
    exclusive = useExclusiveAction();
  const availability = useSeatAvailability(event.id);
  // High-demand events: only fans admitted from the lobby may hold seats.
  // The server enforces this too; the UI just explains it.
  const queued = dataSource === "supabase" && !!event.waitingRoom?.enabled;
  const room = useWaitingRoom(event.id, queued);
  const admitted = !queued || room.data?.status === "ADMITTED";
  const user = useUser();
  const signedOut = dataSource === "supabase" && user.isSuccess && !user.data;
  // Mark seats the fan already bought. Supabase needs an account for that;
  // demo mode keeps its sample tickets in the browser.
  const tickets = useTickets(dataSource !== "supabase" || !!user.data);
  const ownedSeatIds =
    tickets.data
      ?.filter((t) => t.eventId === event.id && t.status !== "CANCELLED")
      .map((t) => t.seat.seatId) ?? [];
  const [signInOpen, setSignInOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  // Asked before holding when some of the group's seats were taken.
  const [regroupOpen, setRegroupOpen] = useState(false);
  const {
    eventId,
    selectedSeatIds,
    lostSeatIds,
    toggleSeat,
    replaceSelection,
    reconcile,
    dismissLost,
    clear,
  } = useBookingStore();
  const selected = eventId === event.id ? selectedSeatIds : [];
  const lost = eventId === event.id ? lostSeatIds : [];
  // Anonymous live presence: how many fans are on this map, and which seats
  // they have selected. A hint for fans; the database still decides holds.
  const presence = useSeatPresence(event.id, selected);
  useEffect(() => {
    if (availability.data)
      reconcile(
        event.id,
        availability.data
          .filter((s) => s.status === "AVAILABLE")
          .map((s) => s.seatId),
      );
  }, [availability.data, event.id, reconcile]);
  const reserve = useMutation({
    mutationFn: (seatIds: string[]) =>
      reservationsService.createReservation(event.id, seatIds),
    onSuccess: (reservation) => {
      clear();
      client.setQueryData(keys.reservation(reservation.id), reservation);
      void client.invalidateQueries({ queryKey: keys.activeHolds });
      router.push(routes.checkout(reservation.id));
    },
    onError: async (error) => {
      // Signed out (or the session lapsed): say so front and center.
      if (isSignedOut(error)) setSignInOpen(true);
      void client.invalidateQueries({ queryKey: keys.waitingRoom(event.id) });
      if (!(error instanceof APIError && error.code === "SEAT_UNAVAILABLE")) {
        void client.invalidateQueries({ queryKey: keys.seats(event.id) });
        return;
      }
      // Another fan got a seat first, so nothing was held (holds are all or
      // nothing). Find out which seats went, then ask how to keep the group
      // together instead of quietly booking fewer.
      const fresh = await availability.refetch();
      if (!fresh.data) return;
      reconcile(
        event.id,
        fresh.data.filter((s) => s.status === "AVAILABLE").map((s) => s.seatId),
      );
      if (useBookingStore.getState().lostSeatIds.length) setRegroupOpen(true);
    },
  });
  const canHold = !isPastEvent(event.startsAt) && event.status === "PUBLISHED";
  const hold = (seatIds: string[]) => {
    if (signedOut) return setSignInOpen(true);
    if (!admitted) return setQueueOpen(true);
    if (!canHold || !seatIds.length) return;
    void exclusive(() => reserve.mutateAsync(seatIds).catch(() => undefined));
  };
  const items =
    availability.data
      ?.filter((s) => selected.includes(s.seatId))
      .map((s) => ({
        seatId: s.seatId,
        sectionName: s.sectionName,
        row: s.seat.row,
        number: s.seat.number,
        price: s.price,
      })) ?? [];
  const isPast = isPastEvent(event.startsAt);
  return (
    <section id="seats" className="section seating-section">
      <div className="section-heading">
        <div>
          <p className="eyebrow">FIND YOUR SPOT</p>
          <h2>THE BEST SEAT IS YOURS.</h2>
        </div>
        <div className="seating-tools">
          <span className="presence-pill" aria-live="polite">
            <Eye size={15} aria-hidden="true" />
            {presence.viewers > 1
              ? `${presence.viewers} fans viewing now`
              : "Only you on this map right now"}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={availability.isFetching}
            onClick={() => void availability.refetch()}
          >
            <RefreshCw size={15} />
            {availability.isFetching ? "Checking…" : "Refresh availability"}
          </Button>
        </div>
      </div>
      {queued && !admitted && (
        <div className="lobby-banner">
          <DoorOpen size={22} />
          <p>
            <strong>This one’s in high demand.</strong> Fans shop{" "}
            {room.data?.capacity ?? event.waitingRoom?.capacity} at a time. Look
            around the map, then join the lobby to hold seats.
          </p>
          <Button size="sm" onClick={() => setQueueOpen(true)}>
            Join the queue
          </Button>
        </div>
      )}
      {queued && admitted && room.data?.admittedUntil && (
        <AdmittedBanner until={room.data.admittedUntil} />
      )}
      <p className="availability-note" aria-live="polite">
        {availability.data
          ? `${availability.data.filter((s) => s.status === "AVAILABLE").length} seats available · Select up to 8`
          : "Checking seat availability…"}
        <span className="availability-tip">
          {" "}
          · Tip: open this event in a second window and watch seats change live.
        </span>
      </p>
      {availability.isPending ? (
        <PageSkeleton cards={1} />
      ) : availability.isError ? (
        <ErrorState
          error={availability.error}
          retry={() => void availability.refetch()}
        />
      ) : (
        <div className="booking-layout">
          <div className="seat-map-column">
            <GroupFinder
              venue={event.venue}
              seats={availability.data}
              selectedSeatIds={selected}
              othersSelecting={presence.othersSelecting}
              disabled={reserve.isPending}
              onPick={(ids) => replaceSelection(event.id, ids)}
            />
            <SeatMap
              venue={event.venue}
              seats={availability.data}
              selectedSeatIds={selected}
              othersSelecting={presence.othersSelecting}
              ownedSeatIds={ownedSeatIds}
              onToggle={(id) => {
                if (!reserve.isPending) toggleSeat(event.id, id);
              }}
            />
          </div>
          <aside className="booking-summary">
            <p className="eyebrow">YOUR NIGHT, YOUR SEATS</p>
            <h3>
              Your selection <span>({items.length})</span>
            </h3>
            {!items.length ? (
              <div className="selection-empty">
                <Ticket size={28} />
                <p>
                  A good night starts here.
                  <br />
                  Pick a seat on the map.
                </p>
              </div>
            ) : (
              <ReservationSummary items={items} />
            )}
            {lost.length > 0 && (
              <SeatConflictNotice
                seats={availability.data}
                lostSeatIds={lost}
                keptSeatIds={selected}
                onReview={() => setRegroupOpen(true)}
                onDismiss={dismissLost}
              />
            )}
            {selected.length === 8 && (
              <p role="status" className="fine-print">
                You’ve reached the 8-seat limit.
              </p>
            )}
            <InlineError
              error={
                isSignedOut(reserve.error) ||
                // The conflict notice above already explains a lost seat.
                (lost.length > 0 &&
                  reserve.error instanceof APIError &&
                  reserve.error.code === "SEAT_UNAVAILABLE")
                  ? null
                  : reserve.error
              }
            />
            {!admitted ? (
              <Button className="full-width" onClick={() => setQueueOpen(true)}>
                Join the queue
                <ArrowRight size={18} />
              </Button>
            ) : (
              <Button
                className="full-width"
                disabled={
                  !items.length ||
                  reserve.isPending ||
                  isPast ||
                  event.status !== "PUBLISHED"
                }
                onClick={() => {
                  // Part of the group was taken: ask before holding fewer.
                  if (!signedOut && lost.length) setRegroupOpen(true);
                  else hold(selected);
                }}
              >
                {reserve.isPending
                  ? "Requesting hold…"
                  : isPast
                    ? "Event has ended"
                    : "Reserve seats"}
                <ArrowRight size={18} />
              </Button>
            )}
            <p className="fine-print">
              Seats are only held after confirmation from the reservation
              service. You’ll then have 10 minutes to check out.
            </p>
            {items.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                disabled={reserve.isPending}
                onClick={clear}
              >
                Clear selection
              </Button>
            )}
          </aside>
        </div>
      )}
      {availability.data && (
        <GroupSeatingDialog
          open={regroupOpen && lost.length > 0}
          onOpenChange={setRegroupOpen}
          venue={event.venue}
          seats={availability.data}
          lostSeatIds={lost}
          keptSeatIds={selected}
          othersSelecting={presence.othersSelecting}
          holding={reserve.isPending}
          onHold={(ids, choice) => {
            if (choice === "fewer") dismissLost();
            else replaceSelection(event.id, ids);
            setRegroupOpen(false);
            hold(ids);
          }}
        />
      )}
      <SignInToReserveDialog
        open={signInOpen}
        onOpenChange={setSignInOpen}
        eventId={event.id}
      />
      {queued && (
        <JoinQueueDialog
          open={queueOpen}
          onOpenChange={setQueueOpen}
          eventId={event.id}
          eventTitle={event.title}
          capacity={room.data?.capacity ?? event.waitingRoom?.capacity ?? 1}
          windowMinutes={
            room.data?.windowMinutes ?? event.waitingRoom?.windowMinutes ?? 1
          }
          signedIn={!signedOut}
        />
      )}
    </section>
  );
}
const isPastEvent = (startsAt: string) => Date.parse(startsAt) <= Date.now();
function AdmittedBanner({ until }: { until: string }) {
  const clock = useReservationClock(until);
  if (clock.expired) return null;
  return (
    <div className="lobby-banner lobby-banner-open">
      <DoorOpen size={22} />
      <p>
        <strong>You’re in.</strong> Pick your seats before your shopping window
        closes in <time dateTime={until}>{clock.formatted}</time>.
      </p>
    </div>
  );
}
