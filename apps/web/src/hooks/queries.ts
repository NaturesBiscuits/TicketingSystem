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
} from "@/services";
import type { EventFilters } from "@/types/domain";

export const keys = {
  events: ["events"] as const,
  event: (id: string) => ["events", id] as const,
  seats: (id: string) => ["seats", id] as const,
  reservation: (id: string) => ["reservations", id] as const,
  user: ["user"] as const,
  venues: ["venues"] as const,
  tickets: ["tickets"] as const,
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
export const useUser = () =>
  useQuery({ queryKey: keys.user, queryFn: () => authService.getUser() });
export const useTickets = () =>
  useQuery({
    queryKey: keys.tickets,
    queryFn: () => ticketsService.getUserTickets(),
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
      availabilityService.subscribe(eventId, () => {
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
