"use client";
import Link from "next/link";
import { ArrowUpRight, CircleCheck } from "lucide-react";
import { useOrder, useEvent } from "@/hooks/queries";
import { Button } from "@/components/ui/button";
import { ErrorState, PageSkeleton } from "@/components/shared/states";
import { routes } from "@/constants/routes";
import { money, dateTime } from "@/lib/utils";
export function ConfirmationPage({ orderId }: { orderId: string }) {
  const order = useOrder(orderId);
  const event = useEvent(order.data?.eventId ?? "");
  if (order.isPending)
    return (
      <div className="container page">
        <PageSkeleton cards={1} />
      </div>
    );
  if (order.isError)
    return (
      <div className="container page">
        <ErrorState error={order.error} retry={() => void order.refetch()} />
      </div>
    );
  return (
    <div className="container page checkout-page">
      <div className="confirmation-hero">
        <CircleCheck size={58} strokeWidth={1.3} />
        <p className="eyebrow">IT’S OFFICIALLY ON THE CALENDAR.</p>
        <h1>YOU’RE GOING.</h1>
        <p>Your simulated booking is confirmed. Your tickets are ready.</p>
        <div className="confirmation-actions">
          <Button asChild>
            <Link href={routes.tickets}>
              View my tickets
              <ArrowUpRight size={18} />
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={routes.events}>Find the next one</Link>
          </Button>
        </div>
      </div>
      {event.isError ? (
        <ErrorState error={event.error} />
      ) : (
        <div className="booking-summary">
          <h2>{event.data?.title ?? "Loading event…"}</h2>
          <dl className="detail-list">
            <div>
              <dt>Event</dt>
              <dd>{event.data ? dateTime(event.data.startsAt) : "…"}</dd>
            </div>
            <div>
              <dt>Venue</dt>
              <dd>{event.data?.venue.name}</dd>
            </div>
            <div>
              <dt>Tickets</dt>
              <dd>{order.data.ticketIds.length}</dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd>{money(order.data.total)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>Confirmed · Simulated payment</dd>
            </div>
            <div>
              <dt>Order reference</dt>
              <dd>{order.data.id}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
