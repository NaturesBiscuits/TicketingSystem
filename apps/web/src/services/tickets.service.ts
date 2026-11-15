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
};
