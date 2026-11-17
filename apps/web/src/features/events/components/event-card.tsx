import Link from "next/link";
import { ArrowUpRight, MapPin } from "lucide-react";
import { EventPoster } from "./event-poster";
import { money, shortDate } from "@/lib/utils";
import { routes } from "@/constants/routes";
import type { EventListing } from "@/types/domain";
import { WishlistButton } from "@/features/wishlist/components/wishlist-button";
export function EventCard({ event }: { event: EventListing }) {
  return (
    <article className="event-card">
      <Link href={routes.event(event.id)} className="event-card-link">
        <EventPoster event={event} />
        <div className="event-card-date">
          <span>{shortDate(event.startsAt)}</span>
          <span>{event.category}</span>
        </div>
        <div className="event-card-title">
          <h3>{event.title}</h3>
          <ArrowUpRight size={24} />
        </div>
        <p className="event-card-location">
          <MapPin size={14} />
          {event.venue.name} · {event.venue.city}
        </p>
        <p className="event-card-price">
          From <strong>{money(event.minPrice)}</strong>
        </p>
      </Link>
      <WishlistButton eventId={event.id} eventTitle={event.title} />
    </article>
  );
}
