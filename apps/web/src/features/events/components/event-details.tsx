"use client";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarDays,
  FlaskConical,
  MapPin,
  Ticket,
} from "lucide-react";
import { useEvent } from "@/hooks/queries";
import { money, dateTime } from "@/lib/utils";
import { routes } from "@/constants/routes";
import { ErrorState, PageSkeleton } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EventPoster } from "./event-poster";
import { SeatSelection } from "@/features/seating/components/seat-selection";
import { MockControls } from "@/features/reservations/components/mock-controls";
import { WishlistButton } from "@/features/wishlist/components/wishlist-button";
export function EventDetails({
  eventId,
  cancelled = false,
}: {
  eventId: string;
  cancelled?: boolean;
}) {
  const event = useEvent(eventId);
  if (event.isPending)
    return (
      <div className="container page">
        <PageSkeleton cards={1} />
      </div>
    );
  if (event.isError)
    return (
      <div className="container page">
        <ErrorState error={event.error} retry={() => void event.refetch()} />
        <Link className="text-link" href={routes.events}>
          Back to events
        </Link>
      </div>
    );
  const e = event.data;
  return (
    <div className="container page">
      <Link href={routes.events} className="back-link">
        <ArrowLeft size={16} />
        All events
      </Link>
      {e.sandbox && (
        <div className="lobby-banner sandbox-banner" role="note">
          <FlaskConical size={22} aria-hidden="true" />
          <p>
            <strong>This is the Concurrency Lab’s sandbox.</strong> Lab bots
            race for these seats, and everything held, bought or scanned here is
            wiped at the start of every run. Grab a seat while a race is on and
            see who wins.
          </p>
          <Button size="sm" asChild>
            <Link href={routes.lab}>Open the lab</Link>
          </Button>
        </div>
      )}
      {cancelled && (
        <p role="status" className="feedback feedback-success">
          Reservation cancelled. Your seats have been released.
        </p>
      )}
      <div className="event-detail-header">
        <div>
          <Badge>{e.category}</Badge>
          <h1>{e.title}</h1>
          <p className="lede">{e.subtitle}</p>
          <WishlistButton eventId={e.id} eventTitle={e.title} variant="full" />
          <div className="event-facts">
            <p>
              <CalendarDays size={20} />
              <span>
                {dateTime(e.startsAt)}
                <small>
                  Philippine Standard Time · Doors open 1 hour before
                </small>
              </span>
            </p>
            <p>
              <MapPin size={20} />
              <span>
                {e.venue.name}
                <small>{e.venue.address}</small>
              </span>
            </p>
            <p>
              <Ticket size={20} />
              <span>
                {money(e.minPrice)} – {money(e.maxPrice)}
                <small>Reserved seating · Prices in PHP</small>
              </span>
            </p>
          </div>
        </div>
        <EventPoster event={e} />
      </div>
      <section className="event-about">
        <h2>ABOUT THE NIGHT</h2>
        <p>{e.description}</p>
      </section>
      <SeatSelection event={e} />
      <MockControls />
    </div>
  );
}
