"use client";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useVenues } from "@/hooks/queries";
import { PageHeading } from "@/components/shared/page-heading";
import { ErrorState, PageSkeleton } from "@/components/shared/states";
import { SeatMap } from "@/features/seating/components/seat-map";
import { previewSeats } from "@/features/seating/lib/preview";
import { routes } from "@/constants/routes";
export function VenuesPage() {
  const venues = useVenues();
  return (
    <div className="container page">
      <PageHeading
        eyebrow="EVERY PLACE HAS A STORY."
        title="KNOW YOUR VENUE."
        description="Find the room. Get a feel for your seat."
      />
      {venues.isPending ? (
        <PageSkeleton />
      ) : venues.isError ? (
        <ErrorState error={venues.error} retry={() => void venues.refetch()} />
      ) : (
        venues.data.map((venue, i) => (
          <section id={venue.id} className="venue-detail" key={venue.id}>
            <div>
              <span className="venue-number">0{i + 1}</span>
              <h2>{venue.name}</h2>
              <p>{venue.address}</p>
              <p>{venue.description}</p>
              <p>
                {venue.sections.reduce(
                  (sum, s) => sum + s.rows.length * s.seatsPerRow,
                  0,
                )}{" "}
                configured seats · {venue.sections.length} sections
              </p>
              <Link
                className="text-link"
                href={`${routes.events}?location=${encodeURIComponent(venue.city)}`}
              >
                Find an event
                <ArrowUpRight size={17} />
              </Link>
            </div>
            <SeatMap venue={venue} seats={previewSeats(venue)} readOnly />
          </section>
        ))
      )}
    </div>
  );
}
