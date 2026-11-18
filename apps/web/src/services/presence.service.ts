import type { SeatPresenceService } from "@/types/domain";
import { summarizePresence } from "@/features/seating/lib/presence";

// Demo mode: other tabs of this browser stand in for other fans, over a
// BroadcastChannel. Each tab heartbeats its selection; silent tabs drop out.
const HEARTBEAT_MS = 3000;
const STALE_MS = 8000;
type Message =
  | { type: "state"; key: string; seats: string[] }
  | { type: "ping" }
  | { type: "bye"; key: string };

export const presenceService: SeatPresenceService = {
  join(eventId, onChange) {
    if (
      typeof window === "undefined" ||
      typeof BroadcastChannel === "undefined"
    ) {
      onChange({ viewers: 1, othersSelecting: {} });
      return { setSelection() {}, leave() {} };
    }
    const key = crypto.randomUUID();
    let seats: string[] = [];
    const channel = new BroadcastChannel(`ticketing-presence:${eventId}`);
    const peers = new Map<string, { seats: string[]; at: number }>();
    const emit = () => {
      const now = Date.now();
      for (const [k, v] of peers) if (now - v.at > STALE_MS) peers.delete(k);
      onChange(
        summarizePresence(
          Object.fromEntries(
            [...peers].map(([k, v]) => [k, [{ seats: v.seats }]]),
          ),
          key,
        ),
      );
    };
    const announce = () =>
      channel.postMessage({ type: "state", key, seats } satisfies Message);
    channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.type === "ping") announce();
      else if (data.type === "bye") peers.delete(data.key);
      else if (data.key !== key)
        peers.set(data.key, { seats: data.seats, at: Date.now() });
      emit();
    };
    const timer = window.setInterval(() => {
      announce();
      emit();
    }, HEARTBEAT_MS);
    announce();
    channel.postMessage({ type: "ping" } satisfies Message);
    emit();
    return {
      setSelection(ids) {
        seats = ids;
        announce();
      },
      leave() {
        window.clearInterval(timer);
        channel.postMessage({ type: "bye", key } satisfies Message);
        channel.close();
      },
    };
  },
};
