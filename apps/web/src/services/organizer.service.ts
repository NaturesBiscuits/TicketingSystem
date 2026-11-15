import type { OrganizerService } from "./contracts";
import { getState, latency } from "./mocks/state";
export const organizerService: OrganizerService = {
  async getAnalytics() {
    await latency();
    const s = getState();
    const revenue = s.orders.reduce((sum, order) => sum + order.total, 0);
    return {
      revenue,
      ticketsSold: s.tickets.length,
      activeReservations: s.reservations.filter((r) => r.status === "ACTIVE")
        .length,
      publishedEvents: s.events.filter((e) => e.status === "PUBLISHED").length,
      sales: Array.from({ length: 7 }, (_, i) => {
        const d = new Date();
        d.setUTCDate(d.getUTCDate() - 6 + i);
        return {
          label: new Intl.DateTimeFormat("en-PH", {
            month: "short",
            day: "numeric",
            timeZone: "Asia/Manila",
          }).format(d),
          amount: s.orders
            .filter(
              (o) => new Date(o.createdAt).toDateString() === d.toDateString(),
            )
            .reduce((sum, o) => sum + o.total, 0),
        };
      }),
      reservationCounts: ["ACTIVE", "CONFIRMED", "CANCELLED", "EXPIRED"].map(
        (status) => ({
          label: status.toLowerCase(),
          count: s.reservations.filter((r) => r.status === status).length,
        }),
      ),
    };
  },
};
