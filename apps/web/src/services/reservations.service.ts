import type { ReservationsService } from "./contracts";
import { APIError } from "./errors";
import { decideCharge, declineMessages } from "@/lib/payments/test-cards";
import { eventSeats } from "./mocks/selectors";
import {
  activeUserId,
  consumeScenario,
  getState,
  latency,
  uid,
  writeState,
} from "./mocks/state";

export const reservationsService: ReservationsService = {
  async createReservation(eventId, seatIds) {
    await latency();
    const scenario = consumeScenario();
    if (scenario === "NETWORK_ERROR")
      throw new APIError(
        "NETWORK_ERROR",
        "The mock network is unavailable. Your seats have not been reserved. Please retry.",
      );
    if (
      scenario === "INVALID_REQUEST" ||
      !seatIds.length ||
      seatIds.length > 8 ||
      new Set(seatIds).size !== seatIds.length
    )
      throw new APIError(
        "INVALID_REQUEST",
        "Choose between 1 and 8 different available seats.",
      );
    const s = getState();
    const event = s.events.find((e) => e.id === eventId);
    if (
      !event ||
      event.status !== "PUBLISHED" ||
      Date.parse(event.startsAt) <= Date.now()
    )
      throw new APIError(
        "INVALID_REQUEST",
        "This event is not open for booking.",
      );
    const available = eventSeats(s, eventId);
    const seats = seatIds.map((id) => available.find((es) => es.seatId === id));
    if (
      scenario === "SEAT_UNAVAILABLE" ||
      seats.some((es) => !es || es.status !== "AVAILABLE")
    )
      throw new APIError(
        "SEAT_UNAVAILABLE",
        "One or more seats became unavailable. Refresh availability and choose again.",
      );
    const now = Date.now();
    const reservation = {
      id: uid("reservation"),
      userId: activeUserId(s),
      eventId,
      seatIds,
      status: "ACTIVE" as const,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(
        now + (scenario === "RESERVATION_EXPIRED" ? -1 : 600_000),
      ).toISOString(),
      items: seats.map((es) => ({
        seatId: es!.seatId,
        sectionName: es!.sectionName,
        row: es!.seat.row,
        number: es!.seat.number,
        price: es!.price,
      })),
    };
    s.reservations.push(reservation);
    writeState(s, { type: "SEAT_HELD", eventId });
    return reservation;
  },
  async getReservation(id) {
    await latency();
    const s = getState();
    const r = s.reservations.find(
      (r) => r.id === id && r.userId === activeUserId(s),
    );
    if (!r)
      throw new APIError(
        "NOT_FOUND",
        "This reservation could not be found for the current demo user.",
      );
    return r;
  },
  async getActiveReservations() {
    await latency();
    const s = getState();
    const now = Date.now();
    return s.reservations
      .filter(
        (r) =>
          r.userId === activeUserId(s) &&
          r.status === "ACTIVE" &&
          Date.parse(r.expiresAt) > now,
      )
      .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
  },
  async cancelReservation(id) {
    await latency();
    const s = getState();
    const r = s.reservations.find(
      (r) => r.id === id && r.userId === activeUserId(s),
    );
    if (!r) throw new APIError("NOT_FOUND", "Reservation not found.");
    if (r.status === "CONFIRMED")
      throw new APIError(
        "INVALID_REQUEST",
        "This reservation is already confirmed.",
      );
    if (r.status === "ACTIVE") r.status = "CANCELLED";
    writeState(s, { type: "SEAT_RELEASED", eventId: r.eventId });
    return r;
  },
  async confirmReservation(id, requestKey, payment) {
    await latency();
    const scenario = consumeScenario();
    const s = getState();
    if (scenario === "NETWORK_ERROR")
      throw new APIError(
        "NETWORK_ERROR",
        "The mock confirmation failed. Your reservation is still held; please retry.",
      );
    if (!requestKey.trim() || scenario === "INVALID_REQUEST")
      throw new APIError(
        "INVALID_REQUEST",
        "A confirmation request key is required.",
      );
    const r = s.reservations.find(
      (r) => r.id === id && r.userId === activeUserId(s),
    );
    if (!r) throw new APIError("NOT_FOUND", "Reservation not found.");
    if (scenario === "DUPLICATE_CONFIRMATION")
      throw new APIError(
        "DUPLICATE_CONFIRMATION",
        "A duplicate confirmation was detected. Refresh to check your order before retrying.",
      );
    const existing = s.orders.find((o) => o.reservationId === id);
    if (existing) {
      if (existing.requestKey === requestKey) return existing;
      throw new APIError(
        "DUPLICATE_CONFIRMATION",
        "This reservation has already been confirmed. Check your orders.",
      );
    }
    const charge = payment ? decideCharge(payment.cardNumber) : undefined;
    if (charge === null)
      throw new APIError("INVALID_REQUEST", "Enter a valid card number.");
    if (charge?.outcome === "DECLINED")
      throw new APIError(
        "PAYMENT_DECLINED",
        declineMessages[charge.failureCode ?? ""] ??
          "Your payment was declined. Try another card.",
      );
    if (
      r.status === "EXPIRED" ||
      Date.parse(r.expiresAt) <= Date.now() ||
      scenario === "RESERVATION_EXPIRED"
    ) {
      r.status = "EXPIRED";
      writeState(s, { type: "RESERVATION_EXPIRED", eventId: r.eventId });
      throw new APIError(
        "RESERVATION_EXPIRED",
        "Your hold has expired. Please return to the event and select seats again.",
      );
    }
    if (r.status !== "ACTIVE")
      throw new APIError(
        "INVALID_REQUEST",
        "This reservation is no longer active.",
      );
    const orderId = uid("order"),
      createdAt = new Date().toISOString();
    const tickets = r.items.map((seat) => ({
      id: uid("ticket"),
      orderId,
      eventId: r.eventId,
      userId: r.userId,
      seat,
      issuedAt: createdAt,
      status: "VALID" as const,
    }));
    const order = {
      id: orderId,
      reservationId: id,
      eventId: r.eventId,
      userId: r.userId,
      total: r.items.reduce((sum, seat) => sum + seat.price, 0),
      createdAt,
      status: "CONFIRMED" as const,
      ticketIds: tickets.map((t) => t.id),
      requestKey,
    };
    r.status = "CONFIRMED";
    s.orders.push(order);
    s.tickets.push(...tickets);
    writeState(s, { type: "SEAT_SOLD", eventId: r.eventId });
    return order;
  },
};
