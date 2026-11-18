"use client";
import { useEffect, useRef, useState } from "react";
import { presenceService } from "@/services";
import type { SeatPresence, SeatPresenceState } from "@/types/domain";

/** Live count of fans on this seat map and the seats they have selected. */
export function useSeatPresence(eventId: string, selectedSeatIds: string[]) {
  const [state, setState] = useState<SeatPresenceState>({
    viewers: 1,
    othersSelecting: {},
  });
  const presence = useRef<SeatPresence | null>(null);
  const selection = selectedSeatIds.join(",");
  const latest = useRef(selection);
  useEffect(() => {
    latest.current = selection;
    presence.current?.setSelection(selection ? selection.split(",") : []);
  }, [selection]);
  useEffect(() => {
    const joined = presenceService.join(eventId, setState);
    presence.current = joined;
    if (latest.current) joined.setSelection(latest.current.split(","));
    return () => {
      joined.leave();
      presence.current = null;
    };
  }, [eventId]);
  return state;
}
