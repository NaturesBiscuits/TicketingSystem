import type {
  Analytics,
  CheckInResult,
  CheckInSummary,
  EventFilters,
  EventInput,
  EventListing,
  EventSeat,
  Order,
  PaginatedResponse,
  PaymentMethod,
  Reservation,
  Ticket,
  TicketPass,
  User,
  Venue,
  VenueInput,
  WaitingRoomState,
  WishlistItem,
} from "@/types/domain";

export interface EventsService {
  getEvents(
    filters?: Partial<EventFilters>,
  ): Promise<PaginatedResponse<EventListing>>;
  getEventById(id: string): Promise<EventListing>;
  saveEvent(input: EventInput, id?: string): Promise<EventListing>;
  getOrganizerEvents(): Promise<EventListing[]>;
}
export interface SeatsService {
  getEventSeats(eventId: string): Promise<EventSeat[]>;
}
export interface ReservationsService {
  createReservation(eventId: string, seatIds: string[]): Promise<Reservation>;
  getReservation(id: string): Promise<Reservation>;
  /** The current fan's unexpired holds, soonest to expire first. */
  getActiveReservations(): Promise<Reservation[]>;
  cancelReservation(id: string): Promise<Reservation>;
  /**
   * Pays for and confirms a hold. Retrying with the same requestKey is safe:
   * it returns the same order instead of charging or booking twice.
   */
  confirmReservation(
    id: string,
    requestKey: string,
    payment?: PaymentMethod,
  ): Promise<Order>;
}
export interface WishlistService {
  /** Newest first. Requires a signed-in fan. */
  getWishlist(): Promise<WishlistItem[]>;
  /** Saving twice is a no-op. */
  add(eventId: string): Promise<void>;
  remove(eventId: string): Promise<void>;
}
export interface WaitingRoomService {
  getStatus(eventId: string): Promise<WaitingRoomState>;
  join(eventId: string): Promise<WaitingRoomState>;
  leave(eventId: string): Promise<void>;
}
export interface TicketsService {
  getUserTickets(): Promise<Ticket[]>;
  getOrders(): Promise<Order[]>;
  getOrder(id: string): Promise<Order>;
  /** The owner's door pass (QR payload). */
  getTicketPass(ticketId: string): Promise<TicketPass>;
}
export interface CheckInService {
  /** Redeem a pass at a gate. Exactly one scan of a ticket is ever ADMITTED. */
  scan(eventId: string, code: string, gate: string): Promise<CheckInResult>;
  getSummary(eventId: string): Promise<CheckInSummary>;
}
export interface AuthService {
  getUser(): Promise<User | null>;
  login(input: { email: string; password: string }): Promise<User>;
  register(input: {
    name: string;
    email: string;
    password: string;
  }): Promise<User | null>;
  verifyEmail(input: { email: string; token: string }): Promise<User>;
  resendConfirmation(email: string): Promise<void>;
  logout(): Promise<void>;
  updateProfile(input: { name: string }): Promise<User>;
  recoverPassword(email: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
}
export interface VenuesService {
  /** Venues fans can browse (those hosting published events). */
  getVenues(): Promise<Venue[]>;
  /** Venues the signed-in organizer may edit and schedule events at. */
  getOrganizerVenues(): Promise<Venue[]>;
  saveVenue(input: VenueInput, id?: string): Promise<Venue>;
}
export interface OrganizerService {
  getAnalytics(): Promise<Analytics>;
}
