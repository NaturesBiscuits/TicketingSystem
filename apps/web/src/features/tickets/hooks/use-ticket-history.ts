"use client";
import { useQuery } from "@tanstack/react-query";
import { keys } from "@/hooks/queries";
import { eventsService, ticketsService } from "@/services";
export function useTicketHistory(enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...keys.tickets, "history"],
    queryFn: async () => {
      const tickets = await ticketsService.getUserTickets();
      const ids = [...new Set(tickets.map((t) => t.eventId))];
      const events = await Promise.all(
        ids.map((id) => eventsService.getEventById(id)),
      );
      return tickets.map((ticket) => ({
        ticket,
        event: events.find((e) => e.id === ticket.eventId)!,
      }));
    },
  });
}
