import type {
  EventsService,
  OrganizerService,
  SeatsService,
  VenuesService,
} from "@/services/contracts";
import { APIError } from "@/services/errors";
import { filterEvents } from "@/services/mocks/event-filtering";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { toAPIError, unwrap } from "./errors";
import {
  EVENT_COLUMNS,
  VENUE_COLUMNS,
  mapAnalytics,
  mapEvent,
  mapSeat,
  mapVenue,
  type AnalyticsRow,
  type EventRow,
  type SeatMapRow,
  type VenueRow,
} from "./mappers";

const db = () => getSupabaseBrowserClient();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function currentUserId(): Promise<string> {
  const { data } = await db().auth.getUser();
  if (!data.user)
    throw new APIError("UNAUTHENTICATED", "Sign in to manage your events.");
  return data.user.id;
}
async function myOrganizerIds(): Promise<string[]> {
  const userId = await currentUserId();
  const rows = unwrap(
    await db()
      .from("organizer_members")
      .select("organizer_id")
      .eq("user_id", userId),
  ) as { organizer_id: string }[];
  return rows.map((r) => r.organizer_id);
}

async function loadEvent(idOrSlug: string) {
  const query = db().from("events").select(EVENT_COLUMNS);
  const row = unwrap(
    await (
      UUID.test(idOrSlug)
        ? query.eq("id", idOrSlug)
        : query.eq("slug", idOrSlug)
    ).maybeSingle(),
  ) as unknown as EventRow;
  return mapEvent(row);
}

export const supabaseEventsService: EventsService = {
  async getEvents(filters) {
    // Upcoming published events, then the same filter/sort/pagination rules as
    // the mock. Fine for a catalogue of hundreds of events; move filters into
    // SQL (and paginate with range()) before it reaches thousands.
    const rows = unwrap(
      await db()
        .from("events")
        .select(EVENT_COLUMNS)
        .eq("status", "PUBLISHED")
        // The Concurrency Lab's sandbox event is reachable, never listed.
        .eq("is_sandbox", false)
        .gte("starts_at", new Date().toISOString())
        .order("starts_at")
        .limit(500),
    ) as unknown as EventRow[];
    return filterEvents(rows.map(mapEvent), filters);
  },
  getEventById: loadEvent,
  async getOrganizerEvents() {
    const organizerIds = await myOrganizerIds();
    if (!organizerIds.length) return [];
    const rows = unwrap(
      await db()
        .from("events")
        .select(EVENT_COLUMNS)
        .in("organizer_id", organizerIds)
        .order("starts_at"),
    ) as unknown as EventRow[];
    return rows.map(mapEvent);
  },
  async saveEvent(input, id) {
    const { data, error } = await db().rpc("save_event", {
      p_event_id: id ?? null,
      p_payload: {
        title: input.title,
        subtitle: input.subtitle,
        description: input.description,
        category: input.category,
        startsAt: input.startsAt,
        venueId: input.venueId,
        status: input.status,
        poster: input.poster,
        featured: input.featured,
        sectionPrices: Object.fromEntries(
          Object.entries(input.sectionPrices).map(([k, v]) => [k, String(v)]),
        ),
        waitingRoom: input.waitingRoom,
      },
    });
    if (error) throw toAPIError(error);
    return loadEvent(data as string);
  },
};

export const supabaseVenuesService: VenuesService = {
  async getVenues() {
    // RLS limits anonymous reads to venues that host published events.
    const rows = unwrap(
      await db()
        .from("venues")
        .select(VENUE_COLUMNS)
        .eq("is_sandbox", false)
        .order("name"),
    ) as unknown as VenueRow[];
    return rows.map(mapVenue);
  },
  async getOrganizerVenues() {
    const organizerIds = await myOrganizerIds();
    if (!organizerIds.length) return [];
    const rows = unwrap(
      await db()
        .from("venues")
        .select(VENUE_COLUMNS)
        .in("organizer_id", organizerIds)
        .eq("status", "ACTIVE")
        .order("name"),
    ) as unknown as VenueRow[];
    return rows.map(mapVenue);
  },
  async saveVenue(input, id) {
    const { data, error } = await db().rpc("save_venue", {
      p_venue_id: id ?? null,
      p_payload: {
        name: input.name,
        city: input.city,
        address: input.address,
        description: input.description,
        sections: input.sections.map((s) => ({
          name: s.name,
          rows: s.rows,
          seatsPerRow: s.seatsPerRow,
          defaultPrice: s.defaultPrice,
        })),
      },
    });
    if (error) throw toAPIError(error);
    const row = unwrap(
      await db()
        .from("venues")
        .select(VENUE_COLUMNS)
        .eq("id", data as string)
        .single(),
    ) as unknown as VenueRow;
    return mapVenue(row);
  },
};

export const supabaseSeatsService: SeatsService = {
  async getEventSeats(eventId) {
    // The seat-map RPC needs the UUID; resolve a slug first if one was given.
    const event = UUID.test(eventId) ? null : await loadEvent(eventId);
    const id = event?.id ?? eventId;
    const [venueId, rows] = await Promise.all([
      event
        ? Promise.resolve(event.venueId)
        : db()
            .from("events")
            .select("venue_id")
            .eq("id", id)
            .maybeSingle()
            .then((r) => (unwrap(r) as { venue_id: string }).venue_id),
      db().rpc("get_event_seat_map", { p_event_id: id }),
    ]);
    if (rows.error) throw toAPIError(rows.error);
    return ((rows.data ?? []) as SeatMapRow[]).map((row) =>
      mapSeat(row, id, venueId),
    );
  },
};

export const supabaseOrganizerService: OrganizerService = {
  async getAnalytics() {
    const { data, error } = await db().rpc("organizer_analytics");
    if (error) throw toAPIError(error);
    return mapAnalytics(data as AnalyticsRow);
  },
};
