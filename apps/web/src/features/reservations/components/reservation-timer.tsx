"use client";
import { useEffect, useRef } from "react";
import { Clock3 } from "lucide-react";
import { useReservationClock } from "../hooks/use-reservation-clock";
import { cn } from "@/lib/utils";
export function ReservationTimer({
  expiresAt,
  onExpire,
}: {
  expiresAt: string;
  onExpire?: () => void;
}) {
  const { formatted, expired, seconds } = useReservationClock(expiresAt);
  const notified = useRef(false);
  useEffect(() => {
    if (expired && !notified.current) {
      notified.current = true;
      onExpire?.();
    }
  }, [expired, onExpire]);
  return (
    <div className={cn("reservation-timer", seconds < 60 && "timer-urgent")}>
      <Clock3 size={21} />
      <span>
        {expired ? "Your reservation has expired" : "Your seats are held for"}
      </span>
      <time role="timer" aria-label={`Reservation time remaining ${formatted}`}>
        {formatted}
      </time>
    </div>
  );
}
