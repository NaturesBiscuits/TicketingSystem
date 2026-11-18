// Service facade. Components import from "@/services" and never know which
// backend answers. NEXT_PUBLIC_DATA_SOURCE=supabase uses the real database
// (Phase 2-4 migrations required); anything else keeps the browser-only mocks.
import { eventsService as mockEvents } from "./events.service";
import { seatsService as mockSeats } from "./seats.service";
import { reservationsService as mockReservations } from "./reservations.service";
import { ticketsService as mockTickets } from "./tickets.service";
import { venuesService as mockVenues } from "./venues.service";
import { organizerService as mockOrganizer } from "./organizer.service";
import { availabilityService as mockAvailability } from "./availability.service";
import { waitingRoomService as mockWaitingRoom } from "./waiting-room.service";
import { wishlistService as mockWishlist } from "./wishlist.service";
import { presenceService as mockPresence } from "./presence.service";
import { checkInService as mockCheckIn } from "./check-in.service";
import {
  supabaseEventsService,
  supabaseOrganizerService,
  supabaseSeatsService,
  supabaseVenuesService,
} from "./supabase/catalog";
import {
  supabaseReservationsService,
  supabaseTicketsService,
} from "./supabase/booking";
import {
  supabaseAvailabilityService,
  supabasePresenceService,
  supabaseWaitingRoomService,
} from "./supabase/live";
import { supabaseWishlistService } from "./supabase/wishlist";
import { supabaseCheckInService } from "./supabase/check-in";

export const dataSource =
  process.env.NEXT_PUBLIC_DATA_SOURCE === "supabase" ? "supabase" : "mock";
const live = dataSource === "supabase";

export const eventsService = live ? supabaseEventsService : mockEvents;
export const seatsService = live ? supabaseSeatsService : mockSeats;
export const reservationsService = live
  ? supabaseReservationsService
  : mockReservations;
export const ticketsService = live ? supabaseTicketsService : mockTickets;
export const venuesService = live ? supabaseVenuesService : mockVenues;
export const organizerService = live ? supabaseOrganizerService : mockOrganizer;
export const availabilityService = live
  ? supabaseAvailabilityService
  : mockAvailability;
export const waitingRoomService = live
  ? supabaseWaitingRoomService
  : mockWaitingRoom;
export const wishlistService = live ? supabaseWishlistService : mockWishlist;
export const presenceService = live ? supabasePresenceService : mockPresence;
export const checkInService = live ? supabaseCheckInService : mockCheckIn;
export { authService } from "./auth.service";
