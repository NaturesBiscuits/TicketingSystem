import type { WaitingRoomService } from "@/services/contracts";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type {
  SeatAvailabilitySubscription,
  AvailabilityUpdate,
  SeatPresenceService,
  SeatPresenceState,
  SeatStatus,
} from "@/types/domain";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { summarizePresence } from "@/features/seating/lib/presence";
import { toAPIError } from "./errors";
import {
  acquireHub,
  removeChannel,
  throttleLatest,
  type Hub,
} from "./shared-channel";

/** At most one Presence update per tab per this many ms. */
const TRACK_INTERVAL_MS = 2000;
import { mapWaitingRoom, seatStatus, type WaitingRoomRow } from "./mappers";

const db = () => getSupabaseBrowserClient();

// Who else is on this seat map. Realtime Presence on a public topic: each open
// tab tracks a random key and the seat IDs it has selected. No user IDs,
// names or holds are shared. Presence is a courtesy signal only; the database
// still decides every hold. One channel per tab per event (see acquireHub), so
// remounts never attach to a channel that is being torn down.
interface PresenceHub extends Hub {
  last: SeatPresenceState;
  listeners: Map<
    symbol,
    { onChange: (s: SeatPresenceState) => void; seats: string[] }
  >;
  track(): void;
}
function openPresence(eventId: string, previousClosed: Promise<void>) {
  const supabase = db();
  const key = crypto.randomUUID();
  let channel: RealtimeChannel | null = null;
  let joined = false;
  let closed = false;
  /** Last selection sent; null = must (re)send. */
  let sent: string | null = null;
  // Rate-limited: Realtime closes the channel of a client that tracks too
  // often. Sends the current selection, and only when it changed.
  const sender = throttleLatest(() => {
    if (!channel || !joined || closed) return;
    const seats = [
      ...new Set([...hub.listeners.values()].flatMap((l) => l.seats)),
    ].sort();
    const payload = seats.join(",");
    if (payload === sent) return;
    sent = payload;
    void channel.track({ seats });
  }, TRACK_INTERVAL_MS);
  const hub: PresenceHub = {
    last: { viewers: 1, othersSelecting: {} },
    listeners: new Map(),
    track() {
      sender.schedule();
    },
    async close() {
      closed = true;
      sender.cancel();
      await ready;
      if (channel) await removeChannel(supabase, channel);
    },
  };
  const ready = previousClosed.then(() => {
    if (closed) return;
    const ch = supabase.channel(`event:${eventId}:viewers`, {
      config: { presence: { key } },
    });
    channel = ch;
    ch.on("presence", { event: "sync" }, () => {
      hub.last = summarizePresence(
        ch.presenceState<{ seats?: string[] }>(),
        key,
      );
      for (const listener of hub.listeners.values())
        listener.onChange(hub.last);
    }).subscribe((status) => {
      if (status !== "SUBSCRIBED") {
        joined = false;
        return;
      }
      // (Re)joined: the server has no presence for us yet, so always resend.
      joined = true;
      sent = null;
      hub.track();
    });
  });
  return hub;
}
export const supabasePresenceService: SeatPresenceService = {
  join(eventId, onChange) {
    if (typeof window === "undefined") return { setSelection() {}, leave() {} };
    const { hub, release } = acquireHub(`presence:${eventId}`, (previous) =>
      openPresence(eventId, previous),
    );
    const id = Symbol("seat-map");
    hub.listeners.set(id, { onChange, seats: [] });
    onChange(hub.last);
    return {
      setSelection(ids) {
        const listener = hub.listeners.get(id);
        if (!listener) return;
        listener.seats = ids;
        hub.track();
      },
      leave() {
        if (!hub.listeners.delete(id)) return;
        hub.track();
        release();
      },
    };
  },
};

// Live seat map over Supabase Realtime broadcast. The database publishes
// {seatId, status} on "event:<id>:seats" after every booking statement.
// Messages are hints, not truth: each one triggers a snapshot refetch, and so
// does every (re)subscription, so a dropped message or a reconnect can never
// leave the map permanently wrong. Shared per tab like presence.
interface SeatsHub extends Hub {
  listeners: Set<(update: AvailabilityUpdate) => void>;
}
function openSeats(eventId: string, previousClosed: Promise<void>) {
  const supabase = db();
  let channel: RealtimeChannel | null = null;
  let closed = false;
  let subscribedBefore = false;
  const hub: SeatsHub = {
    listeners: new Set(),
    async close() {
      closed = true;
      await ready;
      if (channel) await removeChannel(supabase, channel);
    },
  };
  const emit = (update: AvailabilityUpdate) => {
    for (const listener of hub.listeners) listener(update);
  };
  const ready = previousClosed.then(() => {
    if (closed) return;
    channel = supabase
      .channel(`event:${eventId}:seats`)
      .on("broadcast", { event: "seats_changed" }, ({ payload }) => {
        const seats = (payload?.seats ?? []) as {
          seatId: string;
          status: SeatStatus | "BLOCKED";
        }[];
        emit({
          type: "SNAPSHOT_CHANGED",
          eventId,
          changes: seats.map((s) => ({
            seatId: s.seatId,
            status: seatStatus(s.status),
          })),
        });
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        // Anything may have changed while we were disconnected.
        if (subscribedBefore) emit({ type: "RECONNECTED", eventId });
        subscribedBefore = true;
      });
  });
  return hub;
}
export const supabaseAvailabilityService: SeatAvailabilitySubscription = {
  subscribe(eventId, onUpdate) {
    if (typeof window === "undefined") return () => {};
    const { hub, release } = acquireHub(`seats:${eventId}`, (previous) =>
      openSeats(eventId, previous),
    );
    hub.listeners.add(onUpdate);
    return () => {
      if (!hub.listeners.delete(onUpdate)) return;
      release();
    };
  },
};

async function call(fn: string, eventId: string) {
  const { data, error } = await db().rpc(fn, { p_event_id: eventId });
  if (error) throw toAPIError(error);
  return data;
}
export const supabaseWaitingRoomService: WaitingRoomService = {
  async getStatus(eventId) {
    return mapWaitingRoom(
      (await call("waiting_room_status", eventId)) as WaitingRoomRow,
    );
  },
  async join(eventId) {
    return mapWaitingRoom(
      (await call("join_waiting_room", eventId)) as WaitingRoomRow,
    );
  },
  async leave(eventId) {
    await call("leave_waiting_room", eventId);
  },
};
