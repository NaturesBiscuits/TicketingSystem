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
 * Each hold gets its own row and countdown. A hold is left out on its own
 * checkout page, which already shows that countdown.
 */
export function HoldReminder() {
  const pathname = usePathname();
  const user = useUser();
  // Supabase needs an account to own a hold; demo mode has its sample fan.
  const signedIn = dataSource !== "supabase" || !!user.data;
  const holds = useActiveHolds(signedIn);
  if (!signedIn) return null;
  // Already sorted soonest-to-expire first.
  const visible = (holds.data ?? []).filter(
    (hold) => pathname !== routes.checkout(hold.id),
  );
  if (!visible.length) return null;
  return <HoldPanel holds={visible} />;
}

function HoldPanel({ holds }: { holds: Reservation[] }) {
  // Phones start with the one-line bar so it doesn't cover the page; tap to
  // expand. This only renders client-side, after the holds query has loaded,
  // so reading the viewport here is safe.
  const [open, setOpen] = useState(
    () => !window.matchMedia?.("(max-width: 760px)").matches,
  );
  const soonest = useReservationClock(holds[0].expiresAt);
  const seats = holds[0].items.length;
  const summary =
    holds.length === 1
      ? `${seats} ${seats === 1 ? "seat" : "seats"} on hold`
      : `${holds.length} holds`;
  return (
    <aside
      className={cn(
        "hold-reminder",
        soonest.seconds < 60 && "hold-reminder-urgent",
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
        <span>{summary}</span>
        {/* Collapsed, the bar shows the hold that runs out first. */}
        {!open && (
          <time
            dateTime={holds[0].expiresAt}
            aria-label={`${soonest.formatted} left on your next hold`}
          >
            {soonest.formatted}
          </time>
        )}
        <span className="hold-reminder-chevron">
          {open ? (
            <ChevronDown size={16} aria-hidden="true" />
          ) : (
            <ChevronUp size={16} aria-hidden="true" />
          )}
        </span>
        <span className="sr-only">{open ? "Hide" : "Show"} details</span>
      </button>
      {open && (
        <ul className="hold-reminder-list">
          {holds.map((hold) => (
            <HoldRow key={hold.id} hold={hold} />
          ))}
        </ul>
      )}
    </aside>
  );
}

function HoldRow({ hold }: { hold: Reservation }) {
  const client = useQueryClient();
  const event = useEvent(hold.eventId);
  const clock = useReservationClock(hold.expiresAt);
  useEffect(() => {
    if (!clock.expired) return;
    // The seats went back on sale: refresh the reminder and that seat map.
    void client.invalidateQueries({ queryKey: keys.activeHolds });
    void client.invalidateQueries({ queryKey: keys.seats(hold.eventId) });
  }, [clock.expired, client, hold.eventId]);
  if (clock.expired) return null;
  const title = event.data?.title ?? "Your event";
  return (
    <li className="hold-reminder-item">
      <div className="hold-reminder-item-head">
        <p className="hold-reminder-event">{title}</p>
        <time
          className={cn(clock.seconds < 60 && "hold-reminder-time-urgent")}
          dateTime={hold.expiresAt}
          aria-label={`${clock.formatted} left to check out ${title}`}
        >
          {clock.formatted}
        </time>
      </div>
      <div className="hold-reminder-seats">
        <span className="sr-only">Seats: </span>
        {seatsBySection(hold).map(({ section, seats }) => (
          <div className="hold-seat-group" key={section}>
            <span className="hold-seat-section">{section}</span>
            {seats.map((seat) => (
              <span className="hold-seat-chip" key={seat}>
                {seat}
              </span>
            ))}
          </div>
        ))}
      </div>
      <Button asChild size="sm" className="full-width">
        <Link href={routes.checkout(hold.id)}>
          Finish checkout
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </Button>
    </li>
  );
}

/** "Floor A5, Floor A6, Orchestra B5" -> Floor [A5 A6], Orchestra [B5]. */
function seatsBySection(hold: Reservation) {
  const groups = new Map<string, string[]>();
  for (const item of hold.items) {
    const seats = groups.get(item.sectionName) ?? [];
    seats.push(`${item.row}${item.number}`);
    groups.set(item.sectionName, seats);
  }
  return [...groups].map(([section, seats]) => ({ section, seats }));
}
