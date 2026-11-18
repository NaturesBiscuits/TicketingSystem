// Database rows -> domain objects. Supabase row shapes stop here; React only
// ever sees the domain types in @/types/domain.
import type {
  Analytics,
  Category,
  Event,
  EventListing,
  EventSeat,
  Order,
  QueueStatus,
  Reservation,
  ReservationStatus,
  SeatStatus,
  Ticket,
  Venue,
  VenueSection,
  WaitingRoomState,
} from "@/types/domain";

export interface SectionRow {
  id: string;
  name: string;
  sort_order: number;
  layout_data: {
    rows?: string[] | number;
    seatsPerRow?: number;
    defaultPrice?: number;
  } | null;
}
export interface VenueRow {
  id: string;
  name: string;
  city: string;
  address: string;
  description: string;
  venue_sections: SectionRow[] | null;
}
export interface EventRow {
  id: string;
  organizer_id: string;
  venue_id: string;
  title: string;
  subtitle: string;
  description: string;
  category: Category;
  poster: Event["poster"];
  featured: boolean;
  starts_at: string;
  status: Event["status"];
  waiting_room_enabled: boolean;
  waiting_room_capacity: number;
  waiting_room_window_minutes: number;
  is_sandbox?: boolean;
  venue: VenueRow | null;
  price_tiers: { section_id: string | null; price_minor: number }[] | null;
}
export interface SeatMapRow {
  seat_id: string;
  section_id: string;
  section_name: string;
  row_label: string;
  seat_number: string;
  price_minor: number;
  status: SeatStatus | "BLOCKED";
}
export interface ReservationRow {
  id: string;
  user_id: string;
  event_id: string;
  status: ReservationStatus;
  expires_at: string;
  created_at: string;
  reservation_items:
    | {
        seat_id: string;
        section_name: string;
        row_label: string;
        seat_number: string;
        price_minor: number;
      }[]
    | null;
}
export interface OrderRow {
  id: string;
  reservation_id: string;
  payment_id: string;
  user_id: string;
  event_id: string;
  total_minor: number;
  created_at: string;
  tickets: { id: string }[] | null;
}
export interface TicketRow {
  id: string;
  order_id: string;
  user_id: string;
  event_id: string;
  seat_id: string;
  section_name: string;
  row_label: string;
  seat_number: string;
  price_minor: number;
  status: Ticket["status"];
  issued_at: string;
  used_at?: string | null;
  checked_in_gate?: string | null;
}

export const VENUE_COLUMNS =
  "id, name, city, address, description, venue_sections(id, name, sort_order, layout_data)";
export const EVENT_COLUMNS = `id, organizer_id, venue_id, title, subtitle, description, category, poster, featured, starts_at, status, waiting_room_enabled, waiting_room_capacity, waiting_room_window_minutes, is_sandbox, venue:venues(${VENUE_COLUMNS}), price_tiers(section_id, price_minor)`;
export const RESERVATION_COLUMNS =
  "id, user_id, event_id, status, expires_at, created_at, reservation_items(seat_id, section_name, row_label, seat_number, price_minor)";
export const ORDER_COLUMNS =
  "id, reservation_id, payment_id, user_id, event_id, total_minor, created_at, tickets(id)";
export const TICKET_COLUMNS =
  "id, order_id, user_id, event_id, seat_id, section_name, row_label, seat_number, price_minor, status, issued_at, used_at, checked_in_gate";

const rowLabels = (rows: string[] | number | undefined) =>
  Array.isArray(rows)
    ? rows
    : Array.from({ length: Number(rows) || 0 }, (_, i) =>
        String.fromCharCode(65 + i),
      );
// Seat labels are text in the database (e.g. "12A"); the UI sorts numerically.
const seatNumber = (value: string) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
};

export function mapVenue(row: VenueRow): Venue {
  const sections: VenueSection[] = [...(row.venue_sections ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((s) => ({
      id: s.id,
      name: s.name,
      rows: rowLabels(s.layout_data?.rows),
      seatsPerRow: Number(s.layout_data?.seatsPerRow) || 0,
      defaultPrice: Number(s.layout_data?.defaultPrice) || 0,
    }));
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    address: row.address,
    description: row.description,
    sections,
  };
}

export function mapEvent(row: EventRow): EventListing {
  if (!row.venue) throw new Error(`Event ${row.id} has no readable venue.`);
  const venue = mapVenue(row.venue);
  const sectionPrices: Record<string, number> = {};
  for (const tier of row.price_tiers ?? [])
    if (tier.section_id)
      sectionPrices[tier.section_id] = Number(tier.price_minor);
  const prices = Object.values(sectionPrices);
  const fallback = venue.sections.map((s) => s.defaultPrice);
  const range = prices.length ? prices : fallback.length ? fallback : [0];
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    description: row.description,
    category: row.category,
    startsAt: new Date(row.starts_at).toISOString(),
    venueId: row.venue_id,
    organizerId: row.organizer_id,
    featured: row.featured,
    status: row.status,
    poster: row.poster,
    sectionPrices,
    waitingRoom: {
      enabled: row.waiting_room_enabled,
      capacity: row.waiting_room_capacity,
      windowMinutes: row.waiting_room_window_minutes,
    },
    sandbox: !!row.is_sandbox,
    venue,
    minPrice: Math.min(...range),
    maxPrice: Math.max(...range),
  };
}

/** Blocked seats are configuration, but fans only need "not available". */
export const seatStatus = (status: SeatMapRow["status"]): SeatStatus =>
  status === "BLOCKED" ? "SOLD" : status;

export function mapSeat(
  row: SeatMapRow,
  eventId: string,
  venueId: string,
): EventSeat {
  return {
    id: `${eventId}:${row.seat_id}`,
    eventId,
    seatId: row.seat_id,
    status: seatStatus(row.status),
    price: Number(row.price_minor),
    sectionName: row.section_name,
    seat: {
      id: row.seat_id,
      venueId,
      sectionId: row.section_id,
      row: row.row_label,
      number: seatNumber(row.seat_number),
    },
  };
}

export function mapReservation(
  row: ReservationRow,
  now = Date.now(),
): Reservation {
  const items = (row.reservation_items ?? [])
    .map((i) => ({
      seatId: i.seat_id,
      sectionName: i.section_name,
      row: i.row_label,
      number: seatNumber(i.seat_number),
      price: Number(i.price_minor),
    }))
    .sort((a, b) => a.row.localeCompare(b.row) || a.number - b.number);
  // A lapsed hold is expired the moment its deadline passes, even before the
  // cleanup job updates the row.
  const status =
    row.status === "ACTIVE" && Date.parse(row.expires_at) <= now
      ? "EXPIRED"
      : row.status;
  return {
    id: row.id,
    userId: row.user_id,
    eventId: row.event_id,
    seatIds: items.map((i) => i.seatId),
    status,
    expiresAt: new Date(row.expires_at).toISOString(),
    createdAt: new Date(row.created_at).toISOString(),
    items,
  };
}

export function mapOrder(row: OrderRow): Order {
  return {
    id: row.id,
    reservationId: row.reservation_id,
    userId: row.user_id,
    eventId: row.event_id,
    total: Number(row.total_minor),
    createdAt: new Date(row.created_at).toISOString(),
    status: "CONFIRMED",
    ticketIds: (row.tickets ?? []).map((t) => t.id),
    requestKey: row.payment_id,
  };
}

export function mapTicket(row: TicketRow): Ticket {
  return {
    id: row.id,
    orderId: row.order_id,
    userId: row.user_id,
    eventId: row.event_id,
    status: row.status,
    issuedAt: new Date(row.issued_at).toISOString(),
    usedAt: row.used_at ? new Date(row.used_at).toISOString() : null,
    checkedInGate: row.checked_in_gate ?? null,
    seat: {
      seatId: row.seat_id,
      sectionName: row.section_name,
      row: row.row_label,
      number: seatNumber(row.seat_number),
      price: Number(row.price_minor),
    },
  };
}

export interface AnalyticsRow {
  revenue: number;
  ticketsSold: number;
  activeReservations: number;
  publishedEvents: number;
  sales: { day: string; amount: number }[] | null;
  reservationCounts: { label: string; count: number }[] | null;
}
const dayLabel = new Intl.DateTimeFormat("en-PH", {
  month: "short",
  day: "numeric",
  timeZone: "Asia/Manila",
});
export function mapAnalytics(row: AnalyticsRow): Analytics {
  return {
    revenue: Number(row.revenue),
    ticketsSold: Number(row.ticketsSold),
    activeReservations: Number(row.activeReservations),
    publishedEvents: Number(row.publishedEvents),
    sales: (row.sales ?? []).map((s) => ({
      label: dayLabel.format(new Date(`${s.day}T12:00:00+08:00`)),
      amount: Number(s.amount),
    })),
    reservationCounts: (row.reservationCounts ?? []).map((r) => ({
      label: r.label,
      count: Number(r.count),
    })),
  };
}

export interface WaitingRoomRow {
  enabled: boolean;
  status: QueueStatus;
  position: number | null;
  waiting: number;
  shopping: number;
  capacity: number;
  windowMinutes: number;
  admittedUntil: string | null;
  serverTime: string;
}
export function mapWaitingRoom(row: WaitingRoomRow): WaitingRoomState {
  return {
    enabled: row.enabled,
    status: row.status,
    position: row.position === null ? null : Number(row.position),
    waiting: Number(row.waiting),
    shopping: Number(row.shopping),
    capacity: Number(row.capacity),
    windowMinutes: Number(row.windowMinutes),
    admittedUntil: row.admittedUntil
      ? new Date(row.admittedUntil).toISOString()
      : null,
    serverTime: new Date(row.serverTime).toISOString(),
  };
}
