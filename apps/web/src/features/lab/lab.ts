// Concurrency Lab: shared types and the pure parts of a run (seat picking and
// the latency summary), used by the server route and the page.

export const LAB_SCENARIOS = [
  "same-seat",
  "overlap",
  "webhooks",
  "door",
] as const;
export type LabScenario = (typeof LAB_SCENARIOS)[number];
export const MIN_BOTS = 2;
export const MAX_BOTS = 100;
export const DEFAULT_BOTS = 100;

export interface LabSeat {
  seatId: string;
  row: string;
  number: string;
}
/** One concurrent request: a bot reserving, a webhook delivery, or a scan. */
export interface LabAttempt {
  actor: string;
  /** Won the race (held the seats, created the order, got in). */
  won: boolean;
  /** HELD, SEAT_UNAVAILABLE, ORDER, ADMITTED, ALREADY_USED, ... */
  outcome: string;
  detail?: string;
  /** The error message Postgres raised, when it refused. */
  message?: string;
  /** Round trip from the server route, in ms. */
  ms: number;
  /** What Postgres itself reported for this request. */
  trace?: LabTrace;
}
/** One request as the database saw it (from the lab_*_traced functions). */
export interface LabTrace {
  /** Backend process that served it. Requests share pooled connections. */
  pid: number;
  /** Transaction id; null when the call wrote nothing. */
  xid: string | null;
  /** When Postgres finished it, in ms after the first request reached it. */
  at: number;
  /** Time spent inside the database, including any wait for a row lock. */
  dbMs: number;
}
/** The sandbox rows after the race, read by lab_snapshot. */
export interface LabSnapshot {
  seats: { seat: string; status: string; holder: string | null }[];
  orders: { order: string; tickets: number }[];
  scans: { result: string; gate: string; count: number }[];
}
export interface LabSummary {
  attempts: number;
  winners: number;
  rejected: number;
  outcomes: Record<string, number>;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  elapsedMs: number;
}
/** What the database found when it audited the sandbox after the run. */
export interface LabVerification {
  heldSeats: number;
  soldSeats: number;
  activeHolds: number;
  orders: number;
  tickets: number;
  successfulPayments: number;
  admissions: number;
  seatsInTwoHolds: number;
  partialHolds: number;
  duplicateTickets: number;
  extraOrders: number;
  doubleAdmissions: number;
  violations: number;
  expectedOutcome: boolean;
  passed: boolean;
}
export interface LabRunResult {
  runId: string;
  scenario: LabScenario;
  bots: number;
  /** Seats in the sandbox when the run began. */
  seatCount?: number;
  attempts: LabAttempt[];
  summary: LabSummary;
  verification: LabVerification;
  snapshot?: LabSnapshot;
  quota?: LabQuota;
}
/** This visitor's run budget, counted by the database. */
export interface LabQuota {
  limit: number;
  remaining: number;
  /** Seconds until the oldest run in the window stops counting. */
  resetsInSeconds: number;
}
export interface LabOverview {
  ready: boolean;
  eventId?: string;
  eventSlug?: string;
  running?: boolean;
  totals?: { runs: number; attempts: number; violations: number };
  recent?: {
    id: string;
    /** The four races, or the group seating race (its own tab). */
    scenario: LabScenario | "groups";
    bots: number;
    startedAt: string;
    passed: boolean | null;
    attempts: number | null;
    winners: number | null;
    p95Ms: number | null;
  }[];
}

export const isScenario = (value: unknown): value is LabScenario =>
  typeof value === "string" &&
  (LAB_SCENARIOS as readonly string[]).includes(value);

export const clampBots = (value: unknown) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n)
    ? Math.min(MAX_BOTS, Math.max(MIN_BOTS, n))
    : DEFAULT_BOTS;
};

const byRow = (seats: LabSeat[], row: string) =>
  seats
    .filter((s) => s.row === row)
    .sort((a, b) => Number(a.number) - Number(b.number));

/**
 * The seats each bot asks for. same-seat: everyone wants A1. overlap: each bot
 * wants 3 side-by-side seats somewhere in rows A-B, so most requests collide
 * with several others. Webhooks and door use one fixed hold (C1-C2, D1).
 */
export function seatRequests(
  scenario: LabScenario,
  seats: LabSeat[],
  bots: number,
  random: () => number = Math.random,
): string[][] {
  if (scenario === "same-seat") {
    const [a1] = byRow(seats, "A");
    return Array.from({ length: bots }, () => [a1.seatId]);
  }
  if (scenario === "overlap") {
    const rows = [byRow(seats, "A"), byRow(seats, "B")];
    return Array.from({ length: bots }, () => {
      const row = rows[Math.floor(random() * rows.length)];
      const start = Math.floor(random() * (row.length - 2));
      return row.slice(start, start + 3).map((s) => s.seatId);
    });
  }
  if (scenario === "webhooks")
    return [
      byRow(seats, "C")
        .slice(0, 2)
        .map((s) => s.seatId),
    ];
  return [
    byRow(seats, "D")
      .slice(0, 1)
      .map((s) => s.seatId),
  ];
}

export const seatNames = (seats: LabSeat[], ids: string[]) =>
  ids
    .map((id) => seats.find((s) => s.seatId === id))
    .map((s) => (s ? `${s.row}${s.number}` : "?"))
    .join(" ");

const percentile = (sorted: number[], p: number) =>
  sorted.length
    ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]
    : 0;

export function summarize(
  attempts: LabAttempt[],
  winners: number,
  elapsedMs: number,
): LabSummary {
  const ms = attempts.map((a) => a.ms).sort((a, b) => a - b);
  const outcomes: Record<string, number> = {};
  for (const a of attempts)
    outcomes[a.outcome] = (outcomes[a.outcome] ?? 0) + 1;
  return {
    attempts: attempts.length,
    winners,
    rejected: attempts.filter((a) => !a.won).length,
    outcomes,
    p50Ms: Math.round(percentile(ms, 50)),
    p95Ms: Math.round(percentile(ms, 95)),
    maxMs: Math.round(ms.at(-1) ?? 0),
    elapsedMs: Math.round(elapsedMs),
  };
}
