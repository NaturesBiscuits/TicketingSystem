import type { WaitingRoomService } from "@/services/contracts";
import type {
  SeatAvailabilitySubscription,
  SeatPresenceService,
  SeatStatus,
} from "@/types/domain";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { summarizePresence } from "@/features/seating/lib/presence";
import { toAPIError } from "./errors";
import { mapWaitingRoom, seatStatus, type WaitingRoomRow } from "./mappers";

const db = () => getSupabaseBrowserClient();

// Who else is on this seat map. Realtime Presence on a public topic: each open
// map tracks a random per-tab key and the seat IDs it has selected. No user
// IDs, names or holds are shared. Presence is a courtesy signal only; the
// database still decides every hold.
export const supabasePresenceService: SeatPresenceService = {
  join(eventId, onChange) {
    if (typeof window === "undefined") return { setSelection() {}, leave() {} };
    const supabase = db();
    const key = crypto.randomUUID();
    let seats: string[] = [];
    let joined = false;
    const channel = supabase.channel(`event:${eventId}:viewers`, {
      config: { presence: { key } },
    });
    channel
      .on("presence", { event: "sync" }, () =>
        onChange(
          summarizePresence(channel.presenceState<{ seats?: string[] }>(), key),
        ),
      )
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        joined = true;
        void channel.track({ seats });
      });
    return {
      setSelection(ids) {
        seats = ids;
        if (joined) void channel.track({ seats });
      },
      leave() {
        void supabase.removeChannel(channel);
      },
    };
  },
};

// Live seat map over Supabase Realtime broadcast. The database publishes
// {seatId, status} on "event:<id>:seats" after every booking statement.
// Messages are hints, not truth: each one triggers a snapshot refetch, and so
// does every (re)subscription, so a dropped message or a reconnect can never
// leave the map permanently wrong.
export const supabaseAvailabilityService: SeatAvailabilitySubscription = {
  subscribe(eventId, onUpdate) {
    if (typeof window === "undefined") return () => {};
    const supabase = db();
    let subscribedBefore = false;
    const channel = supabase
      .channel(`event:${eventId}:seats`)
      .on("broadcast", { event: "seats_changed" }, ({ payload }) => {
        const seats = (payload?.seats ?? []) as {
          seatId: string;
          status: SeatStatus | "BLOCKED";
        }[];
        onUpdate({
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
        if (subscribedBefore) onUpdate({ type: "RECONNECTED", eventId });
        subscribedBefore = true;
      });
    return () => {
      void supabase.removeChannel(channel);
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
