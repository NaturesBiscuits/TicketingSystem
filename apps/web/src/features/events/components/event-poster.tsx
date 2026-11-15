import { ArrowUpRight, AudioLines, Asterisk } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Event } from "@/types/domain";
export function EventPoster({
  event,
  hero = false,
}: {
  event: Pick<Event, "title" | "category" | "poster" | "subtitle">;
  hero?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "event-poster",
        `poster-${event.poster}`,
        hero && "poster-hero",
      )}
    >
      <div className="poster-top">
        <span>LIVE / {event.category.toUpperCase()}</span>
        <ArrowUpRight size={hero ? 34 : 22} />
      </div>
      <div className="poster-art">
        {event.poster === "sage" ? (
          <Asterisk strokeWidth={1} />
        ) : event.poster === "ink" ? (
          <AudioLines strokeWidth={1} />
        ) : (
          <div className="poster-orbits">
            <i />
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
      <div className="poster-type">{event.title}</div>
      <div className="poster-bottom">
        <span>{event.subtitle}</span>
        <span>BE THERE.</span>
      </div>
    </div>
  );
}
