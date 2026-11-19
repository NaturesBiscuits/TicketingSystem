import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

/**
 * One Realtime channel per topic per tab, shared and reference counted.
 *
 * Why: `supabase.channel(topic)` returns the EXISTING channel for a topic,
 * including one that is still being removed. A component that unmounts and
 * remounts quickly (React Strict Mode does this on purpose in development;
 * navigating away and back does it too) would attach to a channel that is
 * about to be torn down, then silently receive nothing. Presence then sticks
 * at "only you", and other fans see a join immediately followed by a leave.
 *
 * So: users of a topic share one hub; the hub is closed only after the last
 * user has been gone for RELEASE_DELAY_MS (a remount reuses it, live); and a
 * new hub for a topic is only created once the previous one has fully closed.
 */
const RELEASE_DELAY_MS = 1500;

export interface Hub {
  close(): Promise<void>;
}
interface Slot {
  hub: Hub;
  users: number;
  timer?: ReturnType<typeof setTimeout>;
}
const slots = new Map<string, Slot>();
const closing = new Map<string, Promise<void>>();

export function acquireHub<H extends Hub>(
  topic: string,
  /** Build the hub; open its channel only after `previousClosed` resolves. */
  create: (previousClosed: Promise<void>) => H,
): { hub: H; release(): void } {
  let slot = slots.get(topic);
  if (!slot) {
    slot = { hub: create(closing.get(topic) ?? Promise.resolve()), users: 0 };
    slots.set(topic, slot);
  }
  clearTimeout(slot.timer);
  slot.timer = undefined;
  slot.users += 1;
  const mine = slot;
  let released = false;
  return {
    hub: mine.hub as H,
    release() {
      if (released) return;
      released = true;
      mine.users -= 1;
      if (mine.users > 0) return;
      mine.timer = setTimeout(() => {
        if (slots.get(topic) !== mine || mine.users > 0) return;
        slots.delete(topic);
        const done: Promise<void> = mine.hub
          .close()
          .catch(() => undefined)
          .finally(() => {
            if (closing.get(topic) === done) closing.delete(topic);
          });
        closing.set(topic, done);
      }, RELEASE_DELAY_MS);
    },
  };
}

/** Unsubscribe and make sure the client forgets the channel. */
export async function removeChannel(
  supabase: SupabaseClient,
  channel: RealtimeChannel,
) {
  await supabase.removeChannel(channel);
  // removeChannel only tears down after a clean unsubscribe. If that timed
  // out, tear down anyway so the topic can be opened fresh later.
  if (supabase.getChannels().includes(channel)) channel.teardown();
}

/**
 * Coalesces bursts of calls into at most one `send` per `intervalMs`, always
 * with the latest state (the first call goes out right away). Realtime closes
 * the channel of a client that sends Presence updates too often
 * (ClientPresenceRateLimitReached), so rapid seat clicks must not become one
 * `track()` each.
 */
export function throttleLatest(send: () => void, intervalMs: number) {
  let lastSent = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    schedule() {
      if (timer !== undefined) return; // a send with the latest state is queued
      const wait = Math.max(0, lastSent + intervalMs - Date.now());
      timer = setTimeout(() => {
        timer = undefined;
        lastSent = Date.now();
        send();
      }, wait);
    },
    cancel() {
      clearTimeout(timer);
      timer = undefined;
    },
  };
}
