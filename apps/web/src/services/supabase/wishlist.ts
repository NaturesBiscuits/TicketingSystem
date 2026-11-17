import type { WishlistService } from "@/services/contracts";
import { APIError } from "@/services/errors";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { toAPIError, unwrap } from "./errors";
import { EVENT_COLUMNS, mapEvent, type EventRow } from "./mappers";

const db = () => getSupabaseBrowserClient();
async function requireUser() {
  const { data } = await db().auth.getUser();
  if (!data.user)
    throw new APIError("UNAUTHENTICATED", "Sign in to use your wishlist.");
}

// RLS keeps each wishlist private; user_id comes from the session (column
// default), so the browser never says whose wishlist it is writing to.
export const supabaseWishlistService: WishlistService = {
  async getWishlist() {
    await requireUser();
    const rows = unwrap(
      await db()
        .from("wishlist_items")
        .select(`event_id, created_at, event:events(${EVENT_COLUMNS})`)
        .order("created_at", { ascending: false }),
    ) as unknown as {
      event_id: string;
      created_at: string;
      event: EventRow | null;
    }[];
    // An event can drop out of view (e.g. unpublished); skip it quietly.
    return rows
      .filter((row) => row.event)
      .map((row) => ({
        eventId: row.event_id,
        savedAt: new Date(row.created_at).toISOString(),
        event: mapEvent(row.event!),
      }));
  },
  async add(eventId) {
    await requireUser();
    const { error } = await db()
      .from("wishlist_items")
      .insert({ event_id: eventId });
    // Already saved: the primary key says so, and that is fine.
    if (error && error.code !== "23505") throw toAPIError(error);
  },
  async remove(eventId) {
    await requireUser();
    const { error } = await db()
      .from("wishlist_items")
      .delete()
      .eq("event_id", eventId);
    if (error) throw toAPIError(error);
  },
};
