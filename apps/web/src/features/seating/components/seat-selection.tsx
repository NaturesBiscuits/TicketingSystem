"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, RefreshCw, Ticket } from "lucide-react";
import type { EventListing } from "@/types/domain";
import { useBookingStore } from "@/stores/booking.store";
import { useSeatAvailability, keys } from "@/hooks/queries";
import { useExclusiveAction } from "@/hooks/use-exclusive-action";
import { reservationsService } from "@/services";
import { routes } from "@/constants/routes";
import { Button } from "@/components/ui/button";
import {
  ErrorState,
  InlineError,
  PageSkeleton,
} from "@/components/shared/states";
import { ReservationSummary } from "@/features/reservations/components/reservation-summary";
import { SeatMap } from "./seat-map";
export function SeatSelection({ event }: { event: EventListing }) {
  const router = useRouter(),
    client = useQueryClient(),
    exclusive = useExclusiveAction();
  const availability = useSeatAvailability(event.id);
  const { eventId, selectedSeatIds, toggleSeat, reconcile, clear } =
    useBookingStore();
  const selected = eventId === event.id ? selectedSeatIds : [];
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
    mutationFn: () => reservationsService.createReservation(event.id, selected),
    onSuccess: (reservation) => {
      clear();
      client.setQueryData(keys.reservation(reservation.id), reservation);
      router.push(routes.checkout(reservation.id));
    },
    onError: () => {
      void client.invalidateQueries({ queryKey: keys.seats(event.id) });
    },
  });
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
  const isPast = Date.parse(event.startsAt) <= Date.now();
  return (
    <section id="seats" className="section seating-section">
      <div className="section-heading">
        <div>
          <p className="eyebrow">FIND YOUR SPOT</p>
          <h2>THE BEST SEAT IS YOURS.</h2>
        </div>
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
      <p className="availability-note" aria-live="polite">
        {availability.data
          ? `${availability.data.filter((s) => s.status === "AVAILABLE").length} seats available · Select up to 8`
          : "Checking seat availability…"}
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
          <SeatMap
            venue={event.venue}
            seats={availability.data}
            selectedSeatIds={selected}
            onToggle={(id) => {
              if (!reserve.isPending) toggleSeat(event.id, id);
            }}
          />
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
            {selected.length === 8 && (
              <p role="status" className="fine-print">
                You’ve reached the 8-seat limit.
              </p>
            )}
            <InlineError error={reserve.error} />
            <Button
              className="full-width"
              disabled={
                !items.length ||
                reserve.isPending ||
                isPast ||
                event.status !== "PUBLISHED"
              }
              onClick={() =>
                void exclusive(() =>
                  reserve.mutateAsync().catch(() => undefined),
                )
              }
            >
              {reserve.isPending
                ? "Requesting hold…"
                : isPast
                  ? "Event has ended"
                  : "Reserve seats"}
              <ArrowRight size={18} />
            </Button>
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
    </section>
  );
}
