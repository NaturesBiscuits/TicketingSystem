"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ChevronDown, ChevronUp, Clock3 } from "lucide-react";
import type { Reservation } from "@/types/domain";
import { dataSource } from "@/services";
import { keys, useActiveHolds, useEvent, useUser } from "@/hooks/queries";
import { routes } from "@/constants/routes";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useReservationClock } from "../hooks/use-reservation-clock";

/**
 * Floats on every page while the signed-in fan has seats on hold, so leaving
 * checkout (or the waiting room) never strands a hold with an invisible timer.
 * Hidden on that hold's own checkout page, which already shows the countdown.
 */
export function HoldReminder() {
  const pathname = usePathname();
  const user = useUser();
  // Supabase needs an account to own a hold; demo mode has its sample fan.
  const signedIn = dataSource !== "supabase" || !!user.data;
  const holds = useActiveHolds(signedIn);
  if (!signedIn) return null;
  const visible = (holds.data ?? []).filter(
    (hold) => pathname !== routes.checkout(hold.id),
  );
  if (!visible.length) return null;
  const [next, ...others] = visible;
  return <HoldCard key={next.id} hold={next} others={others.length} />;
}

function HoldCard({ hold, others }: { hold: Reservation; others: number }) {
  const client = useQueryClient();
  const event = useEvent(hold.eventId);
  const clock = useReservationClock(hold.expiresAt);
  // Phones start with the one-line bar (count + timer) so it doesn't cover
  // the page; tap to expand. This card only renders client-side, after the
  // holds query has loaded, so reading the viewport here is safe.
  const [open, setOpen] = useState(
    () => !window.matchMedia?.("(max-width: 760px)").matches,
  );
  useEffect(() => {
    if (!clock.expired) return;
    // The seats went back on sale: refresh the reminder and that seat map.
    void client.invalidateQueries({ queryKey: keys.activeHolds });
    void client.invalidateQueries({ queryKey: keys.seats(hold.eventId) });
  }, [clock.expired, client, hold.eventId]);
  if (clock.expired) return null;
  const seats = hold.items.length;
  return (
    <aside
      className={cn(
        "hold-reminder",
        clock.seconds < 60 && "hold-reminder-urgent",
        !open && "hold-reminder-closed",
      )}
      aria-label="Seats on hold"
    >
      <button
        type="button"
        className="hold-reminder-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Clock3 size={18} aria-hidden="true" />
        <span>
          {seats} {seats === 1 ? "seat" : "seats"} on hold
        </span>
        <time
          dateTime={hold.expiresAt}
          aria-label={`${clock.formatted} left to check out`}
        >
          {clock.formatted}
        </time>
        {open ? (
          <ChevronDown size={16} aria-hidden="true" />
        ) : (
          <ChevronUp size={16} aria-hidden="true" />
        )}
        <span className="sr-only">{open ? "Hide" : "Show"} details</span>
      </button>
      {open && (
        <div className="hold-reminder-body">
          <p className="hold-reminder-event">
            {event.data?.title ?? "Your event"}
          </p>
          <p className="hold-reminder-seats">
            {hold.items
              .map((item) => `${item.sectionName} ${item.row}${item.number}`)
              .join(" · ")}
          </p>
          <Button asChild size="sm" className="full-width">
            <Link href={routes.checkout(hold.id)}>
              Finish checkout
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </Button>
          <p className="hold-reminder-note">
            {others > 0
              ? `You have ${others} more ${others === 1 ? "hold" : "holds"}. `
              : ""}
            Seats go back on sale when the timer ends.
          </p>
        </div>
      )}
    </aside>
  );
}
