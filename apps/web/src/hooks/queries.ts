"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  authService,
  availabilityService,
  eventsService,
  organizerService,
  reservationsService,
  seatsService,
  ticketsService,
  venuesService,
  waitingRoomService,
  wishlistService,
} from "@/services";
import type { EventFilters, EventSeat } from "@/types/domain";

export const keys = {
  events: ["events"] as const,
  event: (id: string) => ["events", id] as const,
  seats: (id: string) => ["seats", id] as const,
  reservation: (id: string) => ["reservations", id] as const,
  activeHolds: ["holds", "active"] as const,
  user: ["user"] as const,
  venues: ["venues"] as const,
  organizerVenues: ["organizer", "venues"] as const,
  waitingRoom: (id: string) => ["waiting-room", id] as const,
  wishlist: ["wishlist"] as const,
  tickets: ["tickets"] as const,
  ticketPass: (id: string) => ["tickets", id, "pass"] as const,
  checkIn: (eventId: string) => ["check-in", eventId] as const,
  lab: ["lab"] as const,
  orders: ["orders"] as const,
  organizer: ["organizer"] as const,
};
export const useEvents = (filters: Partial<EventFilters> = {}) =>
  useQuery({
    queryKey: [...keys.events, "list", filters],
    queryFn: () => eventsService.getEvents(filters),
  });
export const useEvent = (id: string) =>
  useQuery({
    queryKey: keys.event(id),
    queryFn: () => eventsService.getEventById(id),
    enabled: !!id,
  });
export const useVenues = () =>
  useQuery({ queryKey: keys.venues, queryFn: () => venuesService.getVenues() });
export const useOrganizerVenues = () =>
  useQuery({
    queryKey: keys.organizerVenues,
    queryFn: () => venuesService.getOrganizerVenues(),
  });
// The lobby polls: each poll also moves the line forward on the server.
export const useWaitingRoom = (eventId: string, enabled = true) =>
  useQuery({
    queryKey: keys.waitingRoom(eventId),
    queryFn: () => waitingRoomService.getStatus(eventId),
    enabled: !!eventId && enabled,
    refetchInterval: (query) =>
      query.state.data?.status === "WAITING" ? 4000 : 15000,
    refetchOnWindowFocus: true,
  });
export const useWishlist = (enabled = true) =>
  useQuery({
    queryKey: keys.wishlist,
    queryFn: () => wishlistService.getWishlist(),
    enabled,
  });
export const useUser = () =>
  useQuery({ queryKey: keys.user, queryFn: () => authService.getUser() });
export const useTickets = (enabled = true) =>
  useQuery({
    queryKey: keys.tickets,
    queryFn: () => ticketsService.getUserTickets(),
    enabled,
  });
export const useOrders = () =>
  useQuery({
    queryKey: keys.orders,
    queryFn: () => ticketsService.getOrders(),
  });
export const useOrder = (id: string) =>
  useQuery({
    queryKey: [...keys.orders, id],
    queryFn: () => ticketsService.getOrder(id),
    enabled: !!id,
  });
export const useOrganizerEvents = () =>
  useQuery({
    queryKey: [...keys.organizer, "events"],
    queryFn: () => eventsService.getOrganizerEvents(),
  });
export const useAnalytics = () =>
  useQuery({
    queryKey: [...keys.organizer, "analytics"],
    queryFn: () => organizerService.getAnalytics(),
    refetchInterval: 15000,
  });
/** The fan's live holds, for the reminder that follows them around the site. */
export const useActiveHolds = (enabled = true) =>
  useQuery({
    queryKey: keys.activeHolds,
    queryFn: () => reservationsService.getActiveReservations(),
    enabled,
    refetchInterval: 30000,
  });
export const useReservation = (id: string) =>
  useQuery({
    queryKey: keys.reservation(id),
    queryFn: () => reservationsService.getReservation(id),
    enabled: !!id,
    refetchInterval: (query) =>
      query.state.data?.status === "ACTIVE" ? 5000 : false,
  });
export function useSeatAvailability(eventId: string) {
  const client = useQueryClient();
  useEffect(
    () =>
      availabilityService.subscribe(eventId, (update) => {
        // Apply the pushed patch immediately so the seat greys out at once,
        // then refetch: the server snapshot stays the source of truth.
        if (update.changes?.length) {
          const changes = new Map(
            update.changes.map((c) => [c.seatId, c.status]),
          );
          client.setQueryData<EventSeat[]>(keys.seats(eventId), (seats) =>
            seats?.map((seat) =>
              changes.has(seat.seatId)
                ? { ...seat, status: changes.get(seat.seatId)! }
                : seat,
            ),
          );
        }
        void client.invalidateQueries({ queryKey: keys.seats(eventId) });
      }),
    [client, eventId],
  );
  return useQuery({
    queryKey: keys.seats(eventId),
    queryFn: () => seatsService.getEventSeats(eventId),
    enabled: !!eventId,
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: "always",
  });
}
