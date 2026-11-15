"use client";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, MapPin, MoveUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, PageSkeleton } from "@/components/shared/states";
import { useEvents, useVenues } from "@/hooks/queries";
import { routes } from "@/constants/routes";
import { EventCard } from "./event-card";
import { EventPoster } from "./event-poster";
import { EventSearch } from "./event-search";
import { categories } from "@/constants/events";
export function HomePage() {
  const events = useEvents({ pageSize: 30 }),
    venues = useVenues();
  const featured = events.data?.data.filter((e) => e.featured) ?? [];
  const heroEvent = featured.find((e) => e.id === "after-hours") ?? featured[0];
  return (
    <>
      <section className="hero container">
        <div className="hero-copy">
          <p className="eyebrow">
            <span className="live-dot" />
            LESS ORDINARY. MORE LIVE.
          </p>
          <h1>
            YOU HAD
            <br />
            TO <span>BE THERE.</span>
          </h1>
          <p className="hero-description">
            The lights go down. The crowd comes alive.
            <br />
            Find the moments you’ll talk about tomorrow.
          </p>
          <Link href={routes.events} className="text-link">
            Explore what’s on
            <ArrowUpRight size={20} />
          </Link>
          <div className="hero-bottom-note">
            <span>YOUR NEXT GREAT NIGHT STARTS HERE</span>
            <ArrowDown size={20} />
          </div>
        </div>
        <div className="hero-feature">
          {heroEvent ? (
            <Link
              href={routes.event(heroEvent.id)}
              aria-label={`Explore ${heroEvent.title}`}
            >
              <EventPoster event={heroEvent} hero />
              <div className="hero-feature-caption">
                <span>
                  <b>IN THE SPOTLIGHT</b>
                  <br />
                  {heroEvent.venue.name} · {heroEvent.category}
                </span>
                <span className="round-arrow">
                  <MoveUpRight size={26} />
                </span>
              </div>
            </Link>
          ) : (
            <div className="hero-placeholder">
              <span>
                LIVE IS
                <br />
                BETTER.
              </span>
            </div>
          )}
        </div>
      </section>
      <div className="container">
        <EventSearch />
      </div>
      <section
        className="category-strip container"
        aria-label="Browse by category"
      >
        <span className="eyebrow">YOUR KIND OF LIVE</span>
        <div>
          {categories.map((category, i) => (
            <Link key={category} href={`${routes.events}?category=${category}`}>
              <span className="category-number">0{i + 1}</span>
              {category}
              <ArrowUpRight size={19} />
            </Link>
          ))}
        </div>
      </section>
      <section className="container section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">WORTH MAKING PLANS FOR</p>
            <h2>
              ON THE RADAR<span className="orange">.</span>
            </h2>
          </div>
          <Link className="text-link" href={routes.events}>
            All events
            <ArrowUpRight size={18} />
          </Link>
        </div>
        {events.isPending ? (
          <PageSkeleton />
        ) : events.isError ? (
          <ErrorState
            error={events.error}
            retry={() => void events.refetch()}
          />
        ) : (
          <div className="event-grid">
            {featured.slice(0, 3).map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        )}
      </section>
      <section className="upcoming-section">
        <div className="container section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">PUT IT ON THE CALENDAR</p>
              <h2>COMING UP NEXT</h2>
            </div>
            <ArrowDown size={28} />
          </div>
          {events.isPending ? (
            <PageSkeleton />
          ) : events.isError ? (
            <ErrorState error={events.error} />
          ) : (
            <div className="event-list">
              {events.data.data.slice(0, 4).map((event) => (
                <Link
                  key={event.id}
                  href={routes.event(event.id)}
                  className="event-row"
                >
                  <span className="event-row-date">
                    {new Intl.DateTimeFormat("en-PH", {
                      month: "short",
                      day: "2-digit",
                      timeZone: "Asia/Manila",
                    }).format(new Date(event.startsAt))}
                  </span>
                  <span>
                    <strong>{event.title}</strong>
                    <small>
                      {event.venue.name} · {event.venue.city}
                    </small>
                  </span>
                  <span className="event-row-category">{event.category}</span>
                  <ArrowUpRight size={24} />
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
      <section className="container section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">GREAT ROOMS. GREAT MEMORIES.</p>
            <h2>KNOW THE PLACE</h2>
          </div>
          <Link className="text-link" href={routes.venues}>
            All venues
            <ArrowUpRight size={18} />
          </Link>
        </div>
        {venues.isPending ? (
          <PageSkeleton />
        ) : venues.isError ? (
          <ErrorState
            error={venues.error}
            retry={() => void venues.refetch()}
          />
        ) : (
          <div className="venue-grid">
            {venues.data.map((venue, i) => (
              <Link
                key={venue.id}
                href={`${routes.venues}#${venue.id}`}
                className="venue-preview"
              >
                <span className="venue-number">
                  0{i + 1}
                  <ArrowUpRight size={28} />
                </span>
                <h3>{venue.name}</h3>
                <p>
                  <MapPin size={15} />
                  {venue.city}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>
      <section className="closing-callout">
        <div className="container">
          <h2>
            MAKE ROOM
            <br />
            FOR A GOOD NIGHT.
          </h2>
          <Button variant="outline" asChild>
            <Link href={routes.events}>
              Find your event
              <ArrowUpRight size={20} />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
