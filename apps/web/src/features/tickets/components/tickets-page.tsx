"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/shared/page-heading";
import {
  EmptyState,
  ErrorState,
  PageSkeleton,
} from "@/components/shared/states";
import { routes } from "@/constants/routes";
import { isSignedOut } from "@/services/errors";
import { DemoDataNotice } from "./demo-data-notice";
import { useTicketHistory } from "../hooks/use-ticket-history";
import { TicketCard } from "./ticket-card";
export function TicketsPage() {
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const history = useTicketHistory();
  const items =
    history.data?.filter(
      ({ event }) =>
        Date.parse(event.startsAt) > Date.now() === (tab === "upcoming"),
    ) ?? [];
  return (
    <div className="container page">
      <PageHeading
        eyebrow="GOOD TIMES, ALL IN ONE PLACE."
        title="YOUR TICKETS."
        description="Your seat is waiting. Keep the details close."
      />
      <DemoDataNotice />
      <div className="ticket-tabs" aria-label="Ticket periods">
        {(["upcoming", "past"] as const).map((t) => (
          <Button
            key={t}
            variant={tab === t ? "default" : "ghost"}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t === "upcoming" ? "Upcoming" : "Past events"}
          </Button>
        ))}
      </div>
      {history.isPending ? (
        <PageSkeleton cards={2} />
      ) : isSignedOut(history.error) ? (
        <EmptyState
          title="Sign in to see your tickets."
          description="Your tickets are tied to your account, so only you can see them."
          href={routes.loginNext(routes.tickets)}
          action="Sign in"
        />
      ) : history.isError ? (
        <ErrorState
          error={history.error}
          retry={() => void history.refetch()}
        />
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
    </div>
  );
}
