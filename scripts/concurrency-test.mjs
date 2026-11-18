// LOCAL ONLY. Proves the booking guarantees under real concurrency, over HTTP,
// through the same PostgREST API the browser uses.
//
//   node scripts/concurrency-test.mjs            (default 50 fans)
//   RACE_FANS=200 node scripts/concurrency-test.mjs
//
// Scenarios
//   1. N fans click "Reserve" on the SAME seat at the same moment -> exactly 1 wins.
//   2. N fans each grab 2 seats from a small overlapping pool -> no seat is held
//      twice and every winning hold has both seats (all-or-nothing).
//   3. The payment webhook fires 10 times at once for one payment -> exactly
//      1 order and 1 ticket per seat.
//   4. 10 door scanners at 2 gates scan the same ticket at once -> exactly 1
//      admission; the other 9 are told which gate let the fan in.
//
// Fans are created through the local Auth admin API and use short-lived tokens
// signed with the local JWT secret (no sign-in rate limits, no passwords). Keys
// are read from `supabase status` stdout and never printed or written to disk.
import { createHmac, randomUUID } from "node:crypto";
import { getLocalSupabase } from "./local-supabase.mjs";

const { local, api } = getLocalSupabase();
const FANS = Math.min(Math.max(Number(process.env.RACE_FANS) || 50, 2), 500);
const EVENT_ID = "30000000-0000-4000-8000-000000000001"; // After Hours Demo (seed)
const publishable = local.PUBLISHABLE_KEY || local.ANON_KEY;
const secret = local.SECRET_KEY || local.SERVICE_ROLE_KEY;
if (!local.JWT_SECRET || !publishable || !secret)
  throw new Error("Local Supabase status did not include the expected keys.");

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
function tokenFor(userId) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub: userId,
    role: "authenticated",
    aud: "authenticated",
    iat: now,
    exp: now + 600,
  })}`;
  const signature = createHmac("sha256", local.JWT_SECRET)
    .update(body)
    .digest("base64url");
  return `${body}.${signature}`;
}

async function rpc(fn, args, bearer) {
  const started = performance.now();
  const response = await fetch(new URL(`/rest/v1/rpc/${fn}`, api), {
    method: "POST",
    headers: {
      apikey: bearer === secret ? secret : publishable,
      authorization: `Bearer ${bearer}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const body = await response.json().catch(() => null);
  return {
    ok: response.ok,
    status: response.status,
    body,
    ms: performance.now() - started,
  };
}
async function admin(path, init = {}) {
  const response = await fetch(new URL(path, api), {
    ...init,
    headers: {
      apikey: secret,
      authorization: `Bearer ${secret}`,
      "content-type": "application/json",
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(`${path}: ${response.status} ${JSON.stringify(body)}`);
  return body;
}
const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return (
    sorted[
      Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
    ] ?? 0
  );
};
const hints = (results) =>
  results
    .filter((r) => !r.ok)
    .reduce((acc, r) => {
      const key = r.body?.hint || r.body?.code || r.status;
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});

// --- Fans ------------------------------------------------------------------
const runId = randomUUID().slice(0, 8);
const fans = [];
for (let i = 0; i < FANS; i += 1) {
  const created = await admin("/auth/v1/admin/users", {
    method: "POST",
    body: JSON.stringify({
      email: `race-${runId}-${i}@ticketing.local`,
      email_confirm: true,
      user_metadata: { name: `Race Fan ${i + 1}` },
    }),
  });
  fans.push({ id: created.id, token: tokenFor(created.id) });
}
const probe = await rpc(
  "get_event_seat_map",
  { p_event_id: EVENT_ID },
  fans[0].token,
);
if (!probe.ok)
  throw new Error(
    `Signed local token rejected (${probe.status}). Is the local stack using the JWT secret?`,
  );
const free = probe.body
  .filter((s) => s.status === "AVAILABLE")
  .map((s) => s.seat_id);
if (free.length < 8)
  throw new Error("Not enough free seats. Reset the local database.");

const report = [];
// --- 1. Same seat, everyone at once --------------------------------------------
{
  const seat = free[0];
  const results = await Promise.all(
    fans.map((fan) =>
      rpc(
        "reserve_seats",
        { p_event_id: EVENT_ID, p_seat_ids: [seat] },
        fan.token,
      ),
    ),
  );
  const winners = results.filter((r) => r.ok);
  const rows = await admin(
    `/rest/v1/event_seats?event_id=eq.${EVENT_ID}&seat_id=eq.${seat}&select=status,reservation_id`,
  );
  const pass =
    winners.length === 1 &&
    rows[0].status === "HELD" &&
    rows[0].reservation_id === winners[0].body;
  report.push({
    scenario: `${FANS} fans, 1 seat`,
    winners: winners.length,
    rejected: JSON.stringify(hints(results)),
    p50ms: percentile(
      results.map((r) => r.ms),
      50,
    ).toFixed(0),
    p95ms: percentile(
      results.map((r) => r.ms),
      95,
    ).toFixed(0),
    result: pass ? "PASS" : "FAIL",
  });
  // Release for the next scenario.
  const winnerIndex = results.findIndex((r) => r.ok);
  if (winnerIndex >= 0)
    await rpc(
      "cancel_reservation",
      { p_reservation_id: winners[0].body },
      fans[winnerIndex].token,
    );
}

// --- 2. Overlapping pairs from a 6-seat pool -------------------------------------
{
  const pool = free.slice(1, 7);
  const pairs = fans.map((_, i) =>
    [pool[i % 6], pool[(i * 5 + 1) % 6]].filter(
      (v, j, a) => a.indexOf(v) === j,
    ),
  );
  const results = await Promise.all(
    fans.map((fan, i) =>
      rpc(
        "reserve_seats",
        { p_event_id: EVENT_ID, p_seat_ids: pairs[i] },
        fan.token,
      ),
    ),
  );
  const winners = results.filter((r) => r.ok).map((r) => r.body);
  const held = await admin(
    `/rest/v1/event_seats?event_id=eq.${EVENT_ID}&seat_id=in.(${pool.join(",")})&status=eq.HELD&select=seat_id,reservation_id`,
  );
  const items = winners.length
    ? await admin(
        `/rest/v1/reservation_items?reservation_id=in.(${winners.join(",")})&select=reservation_id,seat_id`,
      )
    : [];
  const everyWinnerWhole = winners.every((id, k) => {
    const requested =
      pairs[results.findIndex((r) => r.ok && r.body === id)] ?? [];
    return (
      items.filter((x) => x.reservation_id === id).length ===
        requested.length && k >= 0
    );
  });
  const noDoubleHold = new Set(held.map((h) => h.seat_id)).size === held.length;
  const pass = everyWinnerWhole && noDoubleHold && held.length === items.length;
  report.push({
    scenario: `${FANS} fans, overlapping pairs`,
    winners: winners.length,
    rejected: JSON.stringify(hints(results)),
    p50ms: percentile(
      results.map((r) => r.ms),
      50,
    ).toFixed(0),
    p95ms: percentile(
      results.map((r) => r.ms),
      95,
    ).toFixed(0),
    result: pass ? "PASS" : "FAIL",
  });
  await Promise.all(
    results.map((r, i) =>
      r.ok
        ? rpc("cancel_reservation", { p_reservation_id: r.body }, fans[i].token)
        : null,
    ),
  );
}

// --- 3. Duplicate payment webhook ------------------------------------------------
{
  const fan = fans[0];
  const seats = free.slice(1, 3);
  const hold = await rpc(
    "reserve_seats",
    { p_event_id: EVENT_ID, p_seat_ids: seats },
    fan.token,
  );
  if (!hold.ok)
    throw new Error(
      `Could not hold seats for scenario 3: ${JSON.stringify(hold.body)}`,
    );
  const payment = await rpc(
    "start_payment",
    { p_reservation_id: hold.body, p_idempotency_key: `race-${runId}` },
    fan.token,
  );
  const results = await Promise.all(
    Array.from({ length: 10 }, () =>
      rpc(
        "complete_payment",
        {
          p_payment_id: payment.body.paymentId,
          p_outcome: "APPROVED",
          p_provider_ref: `sim_${runId}`,
          p_card_last4: "4242",
        },
        secret,
      ),
    ),
  );
  const orders = await admin(
    `/rest/v1/orders?reservation_id=eq.${hold.body}&select=id`,
  );
  const tickets = await admin(
    `/rest/v1/tickets?event_id=eq.${EVENT_ID}&seat_id=in.(${seats.join(",")})&select=id`,
  );
  const sameOrder = new Set(results.map((r) => r.body?.orderId)).size === 1;
  report.push({
    scenario: "10x duplicate payment webhook",
    winners: orders.length,
    rejected: JSON.stringify(hints(results)),
    p50ms: percentile(
      results.map((r) => r.ms),
      50,
    ).toFixed(0),
    p95ms: percentile(
      results.map((r) => r.ms),
      95,
    ).toFixed(0),
    result:
      orders.length === 1 && tickets.length === 2 && sameOrder
        ? "PASS"
        : "FAIL",
  });
}

// --- 4. Door race: 10 scanners, 2 gates, 1 ticket ---------------------------------
{
  const STAFF = "10000000-0000-4000-8000-000000000001"; // seeded organizer owner
  const staffToken = tokenFor(STAFF);
  const [ticket] = await admin(
    `/rest/v1/tickets?event_id=eq.${EVENT_ID}&user_id=eq.${fans[0].id}&select=id,check_in_secret&limit=1`,
  );
  if (!ticket) throw new Error("Scenario 3 did not leave a ticket to scan.");
  const code = `TKT1.${ticket.id}.${ticket.check_in_secret}`;
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      rpc(
        "check_in_ticket",
        {
          p_event_id: EVENT_ID,
          p_code: code,
          p_gate: i % 2 ? "Gate B" : "Gate A",
        },
        staffToken,
      ),
    ),
  );
  const admitted = results.filter((r) => r.body?.result === "ADMITTED");
  const refused = results.filter((r) => r.body?.result === "ALREADY_USED");
  const winnerGate = admitted[0]?.body?.gate;
  report.push({
    scenario: "10 scanners, 2 gates, 1 ticket",
    winners: admitted.length,
    rejected: JSON.stringify({ ALREADY_USED: refused.length }),
    p50ms: percentile(
      results.map((r) => r.ms),
      50,
    ).toFixed(0),
    p95ms: percentile(
      results.map((r) => r.ms),
      95,
    ).toFixed(0),
    result:
      admitted.length === 1 &&
      refused.length === 9 &&
      refused.every((r) => r.body.usedGate === winnerGate)
        ? "PASS"
        : "FAIL",
  });
}

console.table(report);
console.log(
  "Scenarios 3-4 leave two seats SOLD (one checked in) on the local After Hours Demo event. Reset the local database to restore them.",
);
if (report.some((r) => r.result !== "PASS")) process.exitCode = 1;
