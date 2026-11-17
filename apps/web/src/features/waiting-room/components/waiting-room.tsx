"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Clock3, DoorOpen, Users } from "lucide-react";
import { keys, useEvent, useUser, useWaitingRoom } from "@/hooks/queries";
import { useExclusiveAction } from "@/hooks/use-exclusive-action";
import { useReservationClock } from "@/features/reservations/hooks/use-reservation-clock";
import { waitingRoomService } from "@/services";
import { routes } from "@/constants/routes";
import { dateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  ErrorState,
  InlineError,
  PageSkeleton,
} from "@/components/shared/states";
import type { EventListing, WaitingRoomState } from "@/types/domain";

/** Rough wait: each batch of `capacity` fans shops for up to one window. */
export function estimateWaitMinutes(state: WaitingRoomState) {
  if (!state.position || !state.capacity) return 0;
  return Math.ceil(state.position / state.capacity) * state.windowMinutes;
}

export function WaitingRoom({ eventId }: { eventId: string }) {
  const event = useEvent(eventId);
  const user = useUser();
  if (event.isPending || user.isPending)
    return (
      <div className="container page">
        <PageSkeleton cards={1} />
      </div>
    );
  if (event.isError)
    return (
      <div className="container page">
        <ErrorState error={event.error} retry={() => void event.refetch()} />
      </div>
    );
  return (
    <div className="container page lobby-page">
      <Link className="back-link" href={routes.event(event.data.id)}>
        <ArrowLeft size={16} />
        Back to the event
      </Link>
      {user.data ? (
        <Lobby event={event.data} />
      ) : (
        <div className="lobby-card">
          <p className="eyebrow">THE DOORS OPEN SOON.</p>
          <h1>SAVE YOUR PLACE IN LINE.</h1>
          <p className="lede">
            {event.data.title} is in high demand. Sign in and we’ll hold your
            place in the lobby, first come, first served.
          </p>
          <Button asChild>
            <Link href={routes.loginNext(routes.queue(event.data.id))}>
              Sign in to join the queue
              <ArrowRight size={18} />
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}

function Lobby({ event }: { event: EventListing }) {
  const router = useRouter(),
    client = useQueryClient(),
    exclusive = useExclusiveAction();
  const status = useWaitingRoom(event.id);
  const join = useMutation({
    mutationFn: () => waitingRoomService.join(event.id),
    onSuccess: (state) =>
      client.setQueryData(keys.waitingRoom(event.id), state),
  });
  const leave = useMutation({
    mutationFn: () => waitingRoomService.leave(event.id),
    onSuccess: () => router.push(routes.event(event.id)),
  });
  // Arriving here means "put me in line". Joining is idempotent server-side.
  const joined = useRef(false);
  const state = status.data;
  useEffect(() => {
    if (!state || joined.current || !state.enabled) return;
    if (state.status === "NOT_JOINED") {
      joined.current = true;
      join.mutate();
    }
  }, [state, join]);
  // Remember where the fan started, for the progress bar.
  const start = useRef<number | null>(null);
  if (state?.status === "WAITING" && state.position && start.current === null)
    start.current = state.position;
  const wasWaiting = useRef(false);
  useEffect(() => {
    if (state?.status === "WAITING") wasWaiting.current = true;
    if (state?.status === "ADMITTED" && wasWaiting.current)
      router.push(`${routes.event(event.id)}#seats`);
  }, [state?.status, router, event.id]);

  if (status.isPending) return <PageSkeleton cards={1} />;
  if (status.isError)
    return (
      <ErrorState error={status.error} retry={() => void status.refetch()} />
    );
  if (!state) return null;
  if (!state.enabled)
    return (
      <div className="lobby-card">
        <p className="eyebrow">NO LINE TONIGHT.</p>
        <h1>WALK RIGHT IN.</h1>
        <p className="lede">This event isn’t using a waiting room right now.</p>
        <Button asChild>
          <Link href={`${routes.event(event.id)}#seats`}>
            Choose your seats
            <ArrowRight size={18} />
          </Link>
        </Button>
      </div>
    );

  const heading = (
    <div className="lobby-event">
      <p>{event.title}</p>
      <small>
        {dateTime(event.startsAt)} · {event.venue.name}
      </small>
    </div>
  );
  const stats = (
    <dl className="lobby-stats">
      <div>
        <dt>In line</dt>
        <dd>{state.waiting}</dd>
      </div>
      <div>
        <dt>Shopping now</dt>
        <dd>
          {state.shopping}
          <small> / {state.capacity}</small>
        </dd>
      </div>
      <div>
        <dt>Time to shop</dt>
        <dd>
          {state.windowMinutes}
          <small> min</small>
        </dd>
      </div>
    </dl>
  );

  if (state.status === "ADMITTED" && state.admittedUntil)
    return (
      <div className="lobby-card lobby-admitted">
        {heading}
        <DoorOpen size={44} strokeWidth={1.3} />
        <p className="eyebrow">THE DOORS ARE OPEN.</p>
        <h1>YOU’RE IN.</h1>
        <AdmissionClock until={state.admittedUntil} />
        <Button asChild>
          <Link href={`${routes.event(event.id)}#seats`}>
            Choose your seats
            <ArrowRight size={18} />
          </Link>
        </Button>
        <p className="fine-print">
          Once you hold seats, you get the full 10 minutes to check out.
        </p>
      </div>
    );

  if (state.status === "WAITING" && state.position) {
    const total = start.current ?? state.position;
    const progress =
      total <= 1 ? 92 : Math.round(((total - state.position) / total) * 85 + 7);
    const minutes = estimateWaitMinutes(state);
    return (
      <div className="lobby-card">
        {heading}
        <p className="eyebrow">THE DOORS OPEN SOON.</p>
        <h1>YOU’RE IN THE LOBBY.</h1>
        <div className="lobby-position" aria-live="polite" aria-atomic="true">
          <span className="sr-only">Your place in line:</span>
          <strong>{state.position}</strong>
          <span>
            {state.position === 1
              ? "You’re next."
              : `${state.position - 1} ${state.position === 2 ? "fan" : "fans"} ahead of you`}
          </span>
        </div>
        <div
          className="lobby-progress"
          role="progressbar"
          aria-label="Progress through the line"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
        >
          <div style={{ width: `${progress}%` }} />
        </div>
        <p className="lobby-estimate">
          <Clock3 size={16} />
          About {minutes} {minutes === 1 ? "minute" : "minutes"}, a rough
          estimate that moves as fans finish.
        </p>
        {stats}
        <p className="fine-print">
          <Users size={14} /> Keep this tab open. Refreshing won’t cost you your
          place. When it’s your turn we’ll take you straight to the seat map.
        </p>
        <InlineError error={leave.error} />
        <Button
          variant="ghost"
          size="sm"
          disabled={leave.isPending}
          onClick={() =>
            void exclusive(() => leave.mutateAsync().catch(() => undefined))
          }
        >
          {leave.isPending ? "Leaving…" : "Leave the queue"}
        </Button>
      </div>
    );
  }

  // NOT_JOINED (joining now), EXPIRED, LEFT or COMPLETED.
  const ended = state.status === "EXPIRED" || state.status === "COMPLETED";
  return (
    <div className="lobby-card">
      {heading}
      <p className="eyebrow">
        {state.status === "COMPLETED"
          ? "SEE YOU THERE."
          : state.status === "EXPIRED"
            ? "YOUR TURN RAN OUT."
            : "FINDING YOUR PLACE…"}
      </p>
      <h1>
        {state.status === "COMPLETED"
          ? "YOU’RE BOOKED."
          : state.status === "EXPIRED"
            ? "BACK OF THE LINE?"
            : "JOINING THE LOBBY."}
      </h1>
      {stats}
      <InlineError error={join.error} />
      {(ended || state.status === "LEFT") && (
        <Button
          disabled={join.isPending}
          onClick={() =>
            void exclusive(() => join.mutateAsync().catch(() => undefined))
          }
        >
          {join.isPending ? "Joining…" : "Join the queue again"}
          <ArrowRight size={18} />
        </Button>
      )}
    </div>
  );
}

function AdmissionClock({ until }: { until: string }) {
  const clock = useReservationClock(until);
  return (
    <p className="lobby-clock" aria-live="off">
      Your shopping window closes in{" "}
      <time dateTime={until}>{clock.formatted}</time>
    </p>
  );
}
