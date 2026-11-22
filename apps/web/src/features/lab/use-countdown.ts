"use client";
import { useEffect, useState } from "react";

/** "m:ss" for a wait in seconds. */
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Seconds left until a run is allowed again, or null when it is. */
export function useCountdown(): [number | null, (seconds: number) => void] {
  const [wait, setWait] = useState<{ until: number; now: number } | null>(null);
  const waiting = wait !== null;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setWait((w) => (w && now < w.until ? { ...w, now } : null));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);
  const start = (seconds: number) => {
    const now = Date.now();
    setWait({ until: now + seconds * 1000, now });
  };
  return [
    wait ? Math.max(1, Math.ceil((wait.until - wait.now) / 1000)) : null,
    start,
  ];
}
