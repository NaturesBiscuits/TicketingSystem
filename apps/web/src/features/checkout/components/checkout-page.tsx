"use client";
import { useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
} from "lucide-react";
import { keys, useEvent, useReservation } from "@/hooks/queries";
import { useExclusiveAction } from "@/hooks/use-exclusive-action";
import { useReservationClock } from "@/features/reservations/hooks/use-reservation-clock";
import { reservationsService } from "@/services";
import { routes } from "@/constants/routes";
import { dateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/shared/page-heading";
import {
  EmptyState,
  ErrorState,
  InlineError,
  PageSkeleton,
} from "@/components/shared/states";
import { ReservationSummary } from "@/features/reservations/components/reservation-summary";
import { ReservationTimer } from "@/features/reservations/components/reservation-timer";
import { MockControls } from "@/features/reservations/components/mock-controls";
import type { Reservation } from "@/types/domain";

export function CheckoutPage({ reservationId }: { reservationId: string }) {
  const reservation = useReservation(reservationId);
  if (reservation.isPending)
    return (
      <div className="container page">
        <PageSkeleton cards={1} />
      </div>
    );
  if (reservation.isError)
    return (
      <div className="container page">
        <ErrorState
          error={reservation.error}
          retry={() => void reservation.refetch()}
        />
        <Link href={routes.events} className="text-link">
          Return to events
        </Link>
      </div>
    );
  return <CheckoutContent reservation={reservation.data} />;
}
function CheckoutContent({ reservation }: { reservation: Reservation }) {
  const router = useRouter(),
    client = useQueryClient(),
    exclusive = useExclusiveAction();
  const event = useEvent(reservation.eventId);
  const clock = useReservationClock(reservation.expiresAt);
  const invalidate = useCallback(() => {
    void client.invalidateQueries({
      queryKey: keys.reservation(reservation.id),
    });
    void client.invalidateQueries({
      queryKey: keys.seats(reservation.eventId),
    });
  }, [client, reservation.id, reservation.eventId]);
  const confirm = useMutation({
    mutationFn: () =>
      reservationsService.confirmReservation(
        reservation.id,
        `confirm:${reservation.id}`,
      ),
    onSuccess: (order) => {
      void client.invalidateQueries();
      router.replace(routes.confirmation(order.id));
    },
    onError: invalidate,
  });
  const cancel = useMutation({
    mutationFn: () => reservationsService.cancelReservation(reservation.id),
    onSuccess: () => {
      invalidate();
      router.replace(`${routes.event(reservation.eventId)}?cancelled=true`);
    },
  });
  const pending = confirm.isPending || cancel.isPending;
  const expired = clock.expired || reservation.status === "EXPIRED";
  if (reservation.status === "CONFIRMED")
    return (
      <div className="container page">
        <EmptyState
          title="You’re already booked."
          description="This reservation has been confirmed. Find your order and tickets in your account."
          href={routes.orders}
          action="View orders"
        />
      </div>
    );
  if (reservation.status === "CANCELLED")
    return (
      <div className="container page">
        <EmptyState
          title="Reservation cancelled."
          description="Your seats have been released. You can choose new seats whenever you’re ready."
          href={routes.event(reservation.eventId)}
          action="Choose seats again"
        />
      </div>
    );
  return (
    <div className="container page checkout-page">
      <Link className="back-link" href={routes.event(reservation.eventId)}>
        <ArrowLeft size={16} />
        Back to the event
      </Link>
      <PageHeading
        eyebrow="ONE MORE THING, THEN YOU’RE IN."
        title="MAKE IT A PLAN."
      />
      <ReservationTimer
        expiresAt={reservation.expiresAt}
        onExpire={invalidate}
      />
      {expired && (
        <div role="alert" className="feedback feedback-error">
          <div>
            <strong>Your reservation has expired.</strong>
            <p>Please select seats again to start a new hold.</p>
            <Button asChild variant="outline">
              <Link href={routes.event(reservation.eventId)}>
                Choose seats again
              </Link>
            </Button>
          </div>
        </div>
      )}
      <div className="checkout-layout">
        <div>
          {event.isPending ? (
            <PageSkeleton cards={1} />
          ) : event.isError ? (
            <ErrorState
              error={event.error}
              retry={() => void event.refetch()}
            />
          ) : (
            <div className="checkout-event">
              <p className="eyebrow">YOU’RE GOING TO</p>
              <h2>{event.data.title}</h2>
              <p>{dateTime(event.data.startsAt)}</p>
              <p>
                {event.data.venue.name} · {event.data.venue.city}
              </p>
            </div>
          )}
          <section className="payment-section">
            <h2>PAYMENT METHOD</h2>
            <label className="mock-payment">
              <input type="radio" name="payment" checked readOnly />
              <CreditCard size={25} />
              <span>
                <strong>Simulated payment</strong>
                <small>No card details. No charges.</small>
              </span>
              <CheckCircle2 size={18} />
            </label>
            <p className="fine-print">
              This checkout demonstrates the booking flow. Confirming creates a
              mock order and tickets in this browser.
            </p>
          </section>
          <div className="checkout-assurance">
            <ShieldCheck size={22} />
            <p>
              Review your seats before confirming.
              <br />
              Your hold ends at{" "}
              {new Intl.DateTimeFormat("en-PH", {
                timeStyle: "medium",
                timeZone: "Asia/Manila",
              }).format(new Date(reservation.expiresAt))}{" "}
              PHT.
            </p>
          </div>
        </div>
        <aside className="booking-summary">
          <p className="eyebrow">THE DETAILS</p>
          <h3>Order summary</h3>
          <ReservationSummary items={reservation.items} />
          <InlineError error={confirm.error ?? cancel.error} />
          <Button
            className="full-width"
            disabled={pending || expired || event.isError || event.isPending}
            onClick={() =>
              void exclusive(() => confirm.mutateAsync().catch(() => undefined))
            }
          >
            {confirm.isPending ? "Confirming booking…" : "Confirm booking"}
            <ArrowRight size={18} />
          </Button>
          <Button
            className="full-width"
            variant="ghost"
            disabled={pending || expired}
            onClick={() =>
              void exclusive(() => cancel.mutateAsync().catch(() => undefined))
            }
          >
            {cancel.isPending ? "Cancelling…" : "Cancel reservation"}
          </Button>
          <p className="fine-print">
            Reservation reference
            <br />
            <span className="reference">{reservation.id}</span>
          </p>
        </aside>
      </div>
      <MockControls />
    </div>
  );
}
