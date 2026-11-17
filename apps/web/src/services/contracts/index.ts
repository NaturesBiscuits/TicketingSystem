import type {
  Analytics,
  EventFilters,
  EventInput,
  EventListing,
  EventSeat,
  Order,
  PaginatedResponse,
  Reservation,
  Ticket,
  User,
  Venue,
  VenueInput,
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
  cancelReservation(id: string): Promise<Reservation>;
  confirmReservation(id: string, requestKey: string): Promise<Order>;
}
export interface TicketsService {
  getUserTickets(): Promise<Ticket[]>;
  getOrders(): Promise<Order[]>;
  getOrder(id: string): Promise<Order>;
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
  getVenues(): Promise<Venue[]>;
  saveVenue(input: VenueInput, id?: string): Promise<Venue>;
}
export interface OrganizerService {
  getAnalytics(): Promise<Analytics>;
}
