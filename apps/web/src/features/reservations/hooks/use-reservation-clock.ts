"use client";
import { useEffect, useState } from "react";
export function remainingSeconds(expiresAt: string, now = Date.now()) {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
}
export function useReservationClock(expiresAt: string) {
  const [seconds, setSeconds] = useState(() => remainingSeconds(expiresAt));
  useEffect(() => {
    const tick = () => setSeconds(remainingSeconds(expiresAt));
    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [expiresAt]);
  return {
    seconds,
    expired: seconds <= 0,
    formatted: `${Math.floor(seconds / 60)
      .toString()
      .padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`,
  };
}
