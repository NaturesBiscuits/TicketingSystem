"use client";
import { useCallback, useState } from "react";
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
import { dataSource, reservationsService } from "@/services";
import { APIError } from "@/services/errors";
import { testCards } from "@/lib/payments/test-cards";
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
    void client.invalidateQueries({ queryKey: keys.activeHolds });
  }, [client, reservation.id, reservation.eventId]);
  const [cardNumber, setCardNumber] = useState(cards[0].number);
  const [requestKey, rotateRequestKey] = usePaymentRequestKey(reservation.id);
  const confirm = useMutation({
    mutationFn: () =>
      reservationsService.confirmReservation(reservation.id, requestKey, {
        cardNumber,
      }),
    onSuccess: (order) => {
      forgetPaymentRequestKey(reservation.id);
      void client.invalidateQueries();
      router.replace(routes.confirmation(order.id));
    },
    onError: (error) => {
      // A decline is final for that attempt: the next try is a new payment.
      // A lost reply is NOT: retry with the same key so it finds the result.
      if (error instanceof APIError && error.code === "PAYMENT_DECLINED")
        rotateRequestKey();
      invalidate();
    },
  });
  const unconfirmed =
    confirm.error instanceof APIError &&
    confirm.error.code === "PAYMENT_UNCONFIRMED";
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
            <fieldset className="test-cards" disabled={pending}>
              <legend>
                Simulated test cards. Nothing is charged and card numbers are
                never stored.
              </legend>
              {cards.map((card) => (
                <label
                  key={card.number}
                  className="mock-payment"
                  data-checked={card.number === cardNumber}
                >
                  <input
                    type="radio"
                    name="payment"
                    value={card.number}
                    checked={card.number === cardNumber}
                    onChange={() => setCardNumber(card.number)}
                  />
                  <CreditCard size={25} />
                  <span>
                    <strong>
                      {card.label}{" "}
                      <span className="card-number">
                        •••• {card.number.slice(-4)}
                      </span>
                    </strong>
                    <small>{card.description}</small>
                  </span>
                  {card.number === cardNumber && <CheckCircle2 size={18} />}
                </label>
              ))}
            </fieldset>
            <p className="fine-print">
              {dataSource === "supabase"
                ? "Payments run through a simulated gateway on our server. Your seats stay locked while you pay; the order is created only when the payment confirms."
                : "This checkout demonstrates the booking flow. Confirming creates a mock order and tickets in this browser."}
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
            {confirm.isPending
              ? "Processing payment…"
              : unconfirmed
                ? "Retry: Confirm booking safely"
                : "Confirm booking"}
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

// Mock mode cannot simulate a lost reply or a duplicate webhook (no server).
const cards =
  dataSource === "supabase"
    ? testCards
    : testCards.filter((c) => c.behavior === "NORMAL");

// One idempotency key per payment attempt, kept across refreshes so that a
// retry after a lost reply (or a reload mid-payment) finds the same payment.
const keyStorage = (id: string) => `ticketing-payment-key:${id}`;
function readKey(id: string) {
  try {
    return window.sessionStorage.getItem(keyStorage(id));
  } catch {
    return null;
  }
}
function writeKey(id: string, key: string) {
  try {
    window.sessionStorage.setItem(keyStorage(id), key);
  } catch {
    // Without storage the key still lives for this page view.
  }
}
function forgetPaymentRequestKey(id: string) {
  try {
    window.sessionStorage.removeItem(keyStorage(id));
  } catch {
    // Nothing stored.
  }
}
function usePaymentRequestKey(id: string) {
  const [key, setKey] = useState(() => {
    const existing = typeof window === "undefined" ? null : readKey(id);
    const next = existing ?? `pay-${id}-${crypto.randomUUID()}`;
    if (!existing && typeof window !== "undefined") writeKey(id, next);
    return next;
  });
  const rotate = useCallback(() => {
    const next = `pay-${id}-${crypto.randomUUID()}`;
    writeKey(id, next);
    setKey(next);
  }, [id]);
  return [key, rotate] as const;
}
