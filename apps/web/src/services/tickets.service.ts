import type { TicketsService } from "./contracts";
import { APIError } from "./errors";
import { activeUserId, getState, latency } from "./mocks/state";
export const ticketsService: TicketsService = {
  async getUserTickets() {
    await latency();
    const s = getState();
    return s.tickets.filter((t) => t.userId === activeUserId(s));
  },
  async getOrders() {
    await latency();
    const s = getState();
    return s.orders
      .filter((o) => o.userId === activeUserId(s))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  },
  async getOrder(id) {
    await latency();
    const s = getState();
    const order = s.orders.find(
      (o) => o.id === id && o.userId === activeUserId(s),
    );
    if (!order) throw new APIError("NOT_FOUND", "Order not found.");
    return order;
  },
  async getTicketPass(ticketId) {
    await latency();
    const s = getState();
    const ticket = s.tickets.find(
      (t) => t.id === ticketId && t.userId === activeUserId(s),
    );
    if (!ticket) throw new APIError("NOT_FOUND", "Ticket not found.");
    // Browser-only demo data has no server secret, so the pass says so.
    return {
      code: `DEMO.${ticket.id}`,
      status: ticket.status,
      usedAt: ticket.usedAt ?? null,
      gate: ticket.checkedInGate ?? null,
      demo: true,
    };
  },
};
