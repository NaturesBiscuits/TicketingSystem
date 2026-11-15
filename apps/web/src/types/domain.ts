export type UserRole = "CUSTOMER" | "ORGANIZER" | "ADMIN";
export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}
export type Category = "Music" | "Sports" | "Theatre" | "Comedy" | "Arts";
export interface VenueSection {
  id: string;
  name: string;
  rows: string[];
  seatsPerRow: number;
  defaultPrice: number;
}
export interface Venue {
  id: string;
  name: string;
  city: string;
  address: string;
  description: string;
  sections: VenueSection[];
}
export interface Seat {
  id: string;
  venueId: string;
  sectionId: string;
  row: string;
  number: number;
}
export type SeatStatus = "AVAILABLE" | "HELD" | "SOLD";
export interface EventSeat {
  id: string;
  eventId: string;
  seatId: string;
  status: SeatStatus;
  price: number;
  seat: Seat;
  sectionName: string;
}
export interface Event {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  category: Category;
  startsAt: string;
  venueId: string;
  organizerId: string;
  featured: boolean;
  status: "PUBLISHED" | "DRAFT";
  poster: "orange" | "ink" | "sage" | "rose";
  sectionPrices: Record<string, number>;
}
export interface EventListing extends Event {
  venue: Venue;
  minPrice: number;
  maxPrice: number;
}
export type ReservationStatus =
  | "ACTIVE"
  | "EXPIRED"
  | "CANCELLED"
  | "CONFIRMED";
export interface ReservationItem {
  seatId: string;
  sectionName: string;
  row: string;
  number: number;
  price: number;
}
export interface Reservation {
  id: string;
  userId: string;
  eventId: string;
  seatIds: string[];
  status: ReservationStatus;
  expiresAt: string;
  createdAt: string;
  items: ReservationItem[];
}
export interface Order {
  id: string;
  reservationId: string;
  userId: string;
  eventId: string;
  total: number;
  createdAt: string;
  status: "CONFIRMED";
  ticketIds: string[];
  requestKey: string;
}
export interface Ticket {
  id: string;
  orderId: string;
  userId: string;
  eventId: string;
  seat: ReservationItem;
  status: "VALID" | "USED" | "CANCELLED";
  issuedAt: string;
}
export interface APIResponse<T> {
  data: T;
  message?: string;
}
export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}
export interface EventFilters {
  search: string;
  category: Category | "All";
  location: string;
  from: string;
  to: string;
  sort: "date" | "price-asc" | "price-desc";
  page: number;
  pageSize: number;
}
export type EventInput = Omit<Event, "id" | "organizerId">;
export type VenueInput = Omit<Venue, "id">;
export interface Analytics {
  revenue: number;
  ticketsSold: number;
  activeReservations: number;
  publishedEvents: number;
  sales: { label: string; amount: number }[];
  reservationCounts: { label: string; count: number }[];
}
export type AvailabilityUpdate = {
  type:
    | "SEAT_HELD"
    | "SEAT_RELEASED"
    | "SEAT_SOLD"
    | "RESERVATION_EXPIRED"
    | "RECONNECTED"
    | "SNAPSHOT_CHANGED";
  eventId: string;
};
export interface SeatAvailabilitySubscription {
  subscribe: (
    eventId: string,
    onUpdate: (update: AvailabilityUpdate) => void,
  ) => () => void;
}
