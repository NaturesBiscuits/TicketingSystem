import type { ReservationsService, TicketsService } from "@/services/contracts";
import { APIError } from "@/services/errors";
import type { Ticket } from "@/types/domain";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { declineMessages } from "@/lib/payments/test-cards";
import { toAPIError, unwrap } from "./errors";
import {
  ORDER_COLUMNS,
  RESERVATION_COLUMNS,
  TICKET_COLUMNS,
  mapOrder,
  mapReservation,
  mapTicket,
  type OrderRow,
  type ReservationRow,
  type TicketRow,
} from "./mappers";

const db = () => getSupabaseBrowserClient();

async function requireUser(message: string) {
  const { data } = await db().auth.getUser();
  if (!data.user) throw new APIError("UNAUTHENTICATED", message);
  return data.user;
}
async function loadReservation(id: string) {
  const row = unwrap(
    await db()
      .from("reservations")
      .select(RESERVATION_COLUMNS)
      .eq("id", id)
      .maybeSingle(),
  ) as unknown as ReservationRow;
  return mapReservation(row);
}
async function loadOrder(id: string) {
  const row = unwrap(
    await db().from("orders").select(ORDER_COLUMNS).eq("id", id).maybeSingle(),
  ) as unknown as OrderRow;
  return mapOrder(row);
}

interface PaymentState {
  paymentId: string;
  status: "PENDING" | "SUCCEEDED" | "FAILED" | "REFUNDED";
  orderId: string | null;
  failureCode: string | null;
}
function settle(
  state: Pick<PaymentState, "status" | "orderId" | "failureCode">,
) {
  if (state.status === "SUCCEEDED" && state.orderId)
    return loadOrder(state.orderId);
  if (state.status === "FAILED")
    throw new APIError(
      "PAYMENT_DECLINED",
      declineMessages[state.failureCode ?? ""] ??
        "Your payment was declined. Try another card.",
    );
  if (state.status === "REFUNDED")
    throw new APIError(
      "RESERVATION_EXPIRED",
      "Your hold ran out before the payment finished, so the charge was refunded and no seats were sold. Choose seats again.",
    );
  return null;
}

export const supabaseReservationsService: ReservationsService = {
  async createReservation(eventId, seatIds) {
    await requireUser("Sign in to reserve seats.");
    const { data, error } = await db().rpc("reserve_seats", {
      p_event_id: eventId,
      p_seat_ids: seatIds,
    });
    if (error) throw toAPIError(error);
    return loadReservation(data as string);
  },
  getReservation: loadReservation,
  async getActiveReservations() {
    // Signed out: nothing to remind about (and nothing RLS would return).
    const { data } = await db().auth.getUser();
    if (!data.user) return [];
    // RLS limits rows to the caller's own reservations. Status can still read
    // ACTIVE for a moment after expiry (until the sweep runs), so filter on
    // the deadline too.
    const rows = unwrap(
      await db()
        .from("reservations")
        .select(RESERVATION_COLUMNS)
        .eq("status", "ACTIVE")
        .gt("expires_at", new Date().toISOString())
        .order("expires_at", { ascending: true }),
    ) as unknown as ReservationRow[];
    return rows.map(mapReservation);
  },
  async cancelReservation(id) {
    const { error } = await db().rpc("cancel_reservation", {
      p_reservation_id: id,
    });
    if (error) throw toAPIError(error);
    return loadReservation(id);
  },
  async confirmReservation(id, requestKey, payment) {
    await requireUser("Sign in to check out.");
    // 1. Idempotent: the same key always maps to the same payment.
    const started = await db().rpc("start_payment", {
      p_reservation_id: id,
      p_idempotency_key: requestKey,
    });
    if (started.error) throw toAPIError(started.error);
    const state = started.data as PaymentState;
    const settled = await settle(state);
    if (settled) return settled;
    if (!payment)
      throw new APIError("INVALID_REQUEST", "Choose a payment method.");
    // 2. Charge through the simulated gateway (server route).
    let response: Response;
    try {
      response = await fetch("/api/payments/charge", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          paymentId: state.paymentId,
          cardNumber: payment.cardNumber,
        }),
      });
    } catch {
      throw new APIError(
        "PAYMENT_UNCONFIRMED",
        "We lost the connection while paying. Retry: you won’t be charged twice.",
      );
    }
    const body = (await response.json().catch(() => null)) as
      | (Partial<PaymentState> & { code?: string; message?: string })
      | null;
    if (response.status === 504 || body?.code === "PAYMENT_UNCONFIRMED")
      throw new APIError(
        "PAYMENT_UNCONFIRMED",
        "We didn’t hear back from the payment provider. Retry: you won’t be charged twice.",
      );
    if (!response.ok || !body?.status)
      throw new APIError(
        body?.code === "UNAUTHENTICATED"
          ? "UNAUTHENTICATED"
          : "INVALID_REQUEST",
        body?.message ?? "The payment could not be processed.",
      );
    const order = await settle({
      status: body.status,
      orderId: body.orderId ?? null,
      failureCode: body.failureCode ?? null,
    });
    if (!order)
      throw new APIError(
        "PAYMENT_UNCONFIRMED",
        "Your payment is still processing. Retry in a moment.",
      );
    return order;
  },
};

export const supabaseTicketsService: TicketsService = {
  async getUserTickets() {
    await requireUser("Sign in to see your tickets.");
    const rows = unwrap(
      await db()
        .from("tickets")
        .select(TICKET_COLUMNS)
        .order("issued_at", { ascending: false }),
    ) as unknown as TicketRow[];
    return rows.map(mapTicket);
  },
  async getOrders() {
    await requireUser("Sign in to see your orders.");
    const rows = unwrap(
      await db()
        .from("orders")
        .select(ORDER_COLUMNS)
        .order("created_at", { ascending: false }),
    ) as unknown as OrderRow[];
    return rows.map(mapOrder);
  },
  getOrder: loadOrder,
  async getTicketPass(ticketId) {
    const { data, error } = await db().rpc("get_ticket_pass", {
      p_ticket_id: ticketId,
    });
    if (error) throw toAPIError(error);
    const pass = data as {
      code: string;
      status: Ticket["status"];
      usedAt: string | null;
      gate: string | null;
    };
    return {
      code: pass.code,
      status: pass.status,
      usedAt: pass.usedAt ? new Date(pass.usedAt).toISOString() : null,
      gate: pass.gate,
    };
  },
};
