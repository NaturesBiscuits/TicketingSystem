"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useOrganizerEvents } from "@/hooks/queries";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeading } from "@/components/shared/page-heading";
import {
  EmptyState,
  ErrorState,
  PageSkeleton,
} from "@/components/shared/states";
import { dateTime } from "@/lib/utils";
import { routes } from "@/constants/routes";
export function OrganizerEventsPage() {
  const query = useOrganizerEvents();
  return (
    <>
      <PageHeading eyebrow="FROM IDEA TO ENCORE." title="YOUR EVENTS.">
        <Button asChild>
          <Link href={routes.createEvent}>
            <Plus size={17} />
            Create event
          </Link>
        </Button>
      </PageHeading>
      {query.isPending ? (
        <PageSkeleton cards={2} />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : !query.data.length ? (
        <EmptyState
          title="Your stage is waiting."
          description="Create your first event to get started."
          href={routes.createEvent}
          action="Create event"
        />
      ) : (
        query.data.map((event) => (
          <article className="organizer-event-row" key={event.id}>
            <div>
              <h3>{event.title}</h3>
              <p>{dateTime(event.startsAt)}</p>
              <p>{event.venue.name}</p>
            </div>
            <Badge>{event.status}</Badge>
            <div className="row-actions">
              <Button size="sm" variant="ghost" asChild>
                <Link href={routes.event(event.id)}>Preview</Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link href={routes.editEvent(event.id)}>Edit</Link>
              </Button>
            </div>
          </article>
        ))
      )}
    </>
  );
}
