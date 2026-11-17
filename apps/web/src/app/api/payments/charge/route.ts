// The simulated payment gateway. In production this would be the provider's
// API (charge) plus their webhook calling us back; here one server route plays
// both roles so the flow is visible end to end without a real provider.
//
// Trust boundaries
// * The browser proves who it is with its Supabase session cookie, and can only
//   charge a payment it owns (RLS on payments).
// * The amount was fixed by the database from the hold snapshot; the browser
//   never sends one.
// * Only this server holds the secret key that may call complete_payment.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { decideCharge } from "@/lib/payments/test-cards";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: NextRequest) {
  const input = (await request.json().catch(() => null)) as {
    paymentId?: unknown;
    cardNumber?: unknown;
  } | null;
  if (
    typeof input?.paymentId !== "string" ||
    !UUID.test(input.paymentId) ||
    typeof input.cardNumber !== "string"
  )
    return json(400, {
      code: "INVALID_REQUEST",
      message: "Invalid payment request.",
    });
  const decision = decideCharge(input.cardNumber);
  if (!decision)
    return json(400, {
      code: "INVALID_REQUEST",
      message: "Enter a valid card number.",
    });

  const { url, key } = getSupabaseConfig();
  const user = createServerClient(url, key, {
    cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} },
  });
  const { data: auth } = await user.auth.getUser();
  if (!auth.user)
    return json(401, {
      code: "UNAUTHENTICATED",
      message: "Sign in to check out.",
    });
  const { data: payment } = await user
    .from("payments")
    .select("id, status")
    .eq("id", input.paymentId)
    .maybeSingle();
  if (!payment)
    return json(404, { code: "NOT_FOUND", message: "Payment not found." });

  let admin;
  try {
    admin = getSupabaseAdminClient();
  } catch (error) {
    return json(503, {
      code: "INVALID_REQUEST",
      message:
        error instanceof Error ? error.message : "Payments are not configured.",
    });
  }
  // Gateway latency, so the pending state is visible in the UI.
  if (process.env.NODE_ENV !== "test")
    await new Promise((resolve) => setTimeout(resolve, 900));

  const webhook = () =>
    admin.rpc("complete_payment", {
      p_payment_id: payment.id,
      p_outcome: decision.outcome,
      p_provider_ref: `sim_${crypto.randomUUID().slice(0, 12)}`,
      p_card_last4: decision.last4,
      p_failure_code: decision.failureCode ?? null,
    });
  const deliveries = decision.behavior === "DUPLICATE_WEBHOOK" ? 2 : 1;
  const results = await Promise.all(
    Array.from({ length: deliveries }, webhook),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error)
    return json(502, {
      code: "INVALID_REQUEST",
      message: failed.error.message,
    });
  const state = results[0].data as {
    status: string;
    orderId: string | null;
    failureCode: string | null;
  };

  if (decision.behavior === "DROP_RESPONSE")
    // The charge and order are already committed; the browser just never hears.
    return json(504, {
      code: "PAYMENT_UNCONFIRMED",
      message: "The payment provider did not respond in time.",
    });
  return json(200, {
    status: state.status,
    orderId: state.orderId,
    failureCode: state.failureCode,
    webhookDeliveries: deliveries,
    sameOrder:
      new Set(
        results.map((r) => (r.data as { orderId: string | null }).orderId),
      ).size === 1,
  });
}
