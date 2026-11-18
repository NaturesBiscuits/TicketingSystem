"use client";
import { useState } from "react";
import Link from "next/link";
import { Heart, Lock, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/shared/page-heading";
import {
  EmptyState,
  ErrorState,
  PageSkeleton,
} from "@/components/shared/states";
import { routes } from "@/constants/routes";
import { dataSource } from "@/services";
import { isSignedOut } from "@/services/errors";
import { useUser, useWishlist } from "@/hooks/queries";
import { shortDate } from "@/lib/utils";
import { EventCard } from "@/features/events/components/event-card";
import { useTicketHistory } from "../hooks/use-ticket-history";
import { DemoDataNotice } from "./demo-data-notice";
import { TicketCard } from "./ticket-card";
import { WishlistButton } from "@/features/wishlist/components/wishlist-button";

type Tab = "upcoming" | "past" | "wishlist";
const tabs: { id: Tab; label: string }[] = [
  { id: "upcoming", label: "Upcoming" },
  { id: "past", label: "Past events" },
  { id: "wishlist", label: "Wishlist" },
];

export function TicketsPage() {
  const user = useUser();
  // Tickets and the wishlist belong to an account. (Demo mode keeps its
  // browser-only sample data viewable without one.)
  const signedOut = dataSource === "supabase" && user.isSuccess && !user.data;
  return (
    <div className="container page">
      <PageHeading
        eyebrow="GOOD TIMES, ALL IN ONE PLACE."
        title="YOUR TICKETS."
        description="Your seat is waiting. Keep the details close."
      />
      <DemoDataNotice />
      {user.isPending ? (
        <PageSkeleton cards={2} />
      ) : signedOut ? (
        <LockedTickets />
      ) : (
        <TicketTabs />
      )}
    </div>
  );
}

function TicketTabs() {
  const [tab, setTab] = useState<Tab>("upcoming");
  const history = useTicketHistory(tab !== "wishlist");
  const wishlist = useWishlist(tab === "wishlist");
  const items =
    history.data?.filter(
      ({ event }) =>
        Date.parse(event.startsAt) > Date.now() === (tab === "upcoming"),
    ) ?? [];
  const query = tab === "wishlist" ? wishlist : history;
  return (
    <>
      <div className="ticket-tabs" role="group" aria-label="Ticket views">
        {tabs.map((t) => (
          <Button
            key={t.id}
            variant={tab === t.id ? "default" : "ghost"}
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.id === "wishlist" && <Heart size={15} aria-hidden="true" />}
            {t.label}
          </Button>
        ))}
      </div>
      {query.isPending ? (
        <PageSkeleton cards={2} />
      ) : isSignedOut(query.error) ? (
        <LockedTickets />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : tab === "wishlist" ? (
        !wishlist.data?.length ? (
          <EmptyState
            title="Nothing saved yet."
            description="Tap the heart on any event to keep it here for later."
            href={routes.events}
          />
        ) : (
          <div className="event-grid wishlist-grid">
            {wishlist.data.map((item) => (
              <div key={item.eventId}>
                <EventCard event={item.event} />
                <div className="wishlist-meta">
                  <p className="fine-print">
                    Saved{" "}
                    <time dateTime={item.savedAt}>
                      {shortDate(item.savedAt)}
                    </time>
                  </p>
                  <WishlistButton
                    eventId={item.eventId}
                    eventTitle={item.event.title}
                    variant="full"
                  />
                </div>
              </div>
            ))}
          </div>
        )
      ) : !items.length ? (
        <EmptyState
          title={
            tab === "upcoming"
              ? "Your calendar has room."
              : "The memories start here."
          }
          description={
            tab === "upcoming"
              ? "Book an event and your tickets will appear here."
              : "Your past event tickets will appear here."
          }
          href={routes.events}
        />
      ) : (
        <div className="ticket-list">
          {items.map(({ ticket, event }) => (
            <TicketCard key={ticket.id} ticket={ticket} event={event} />
          ))}
        </div>
      )}
    </>
  );
}

/** Signed out: a blurred, fading preview behind a sign-in prompt. */
function LockedTickets() {
  return (
    <section className="locked-tickets" aria-labelledby="locked-tickets-title">
      <div className="locked-preview" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div className="ticket-card locked-ghost" key={i}>
            <div className="locked-ghost-poster" />
            <div>
              <span className="locked-ghost-line short" />
              <span className="locked-ghost-line" />
              <span className="locked-ghost-line medium" />
            </div>
            <Ticket size={22} />
          </div>
        ))}
      </div>
      <div className="locked-overlay">
        <Lock size={30} strokeWidth={1.5} aria-hidden="true" />
        <p className="eyebrow">YOUR SEATS ARE SAFE WITH US.</p>
        <h2 id="locked-tickets-title">SIGN UP TO SEE YOUR BOUGHT TICKETS.</h2>
        <p>
          Your tickets and wishlist live in your account, so only you can see
          them.
        </p>
        <Button asChild>
          <Link href={routes.loginNext(routes.tickets)}>
            Sign in to see your tickets
          </Link>
        </Button>
        <p className="fine-print">
          New here? <Link href={routes.register}>Create an account</Link>
        </p>
      </div>
    </section>
  );
}
