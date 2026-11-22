// Server-side helpers shared by the lab's runners (/api/lab/run for the four
// races, /api/lab/groups for the group seating race).
import { createHmac } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { LabAttempt, LabQuota, LabSeat } from "@/features/lab/lab";

type Admin = ReturnType<typeof getSupabaseAdminClient>;

export const json = (
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
) =>
  NextResponse.json(body, {
    status,
    headers: { "cache-control": "no-store", ...headers },
  });

/**
 * Who is asking, without keeping their address: an HMAC of the client IP,
 * keyed with the server's secret. On Vercel the platform sets
 * x-forwarded-for itself, so a client can't pick its own.
 */
export function visitorId(request: NextRequest, secret: string) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  return createHmac("sha256", secret).update(`lab-visitor:${ip}`).digest("hex");
}

interface RpcResult {
  data: unknown;
  error: { message: string; hint?: string | null } | null;
}
/** What a lab_*_traced function returns: the outcome plus Postgres's view. */
export interface Traced {
  ok: boolean;
  pid: number;
  xid: string | null;
  startedMs: number;
  finishedMs: number;
  code: string | null;
  message: string | null;
  reservationId?: string | null;
  result?: Record<string, unknown> | null;
}
type Judged = Omit<LabAttempt, "actor" | "ms" | "trace">;
export type Pending = Omit<LabAttempt, "trace"> & { raw?: Traced };

export async function timed(
  actor: string,
  call: () => PromiseLike<RpcResult>,
  judge: (t: Traced) => Judged,
): Promise<Pending> {
  const started = performance.now();
  const r = await call();
  const ms = performance.now() - started;
  // r.error means the call never ran (network, permissions). A refusal by the
  // booking rules comes back as data with ok = false.
  if (r.error || !r.data)
    return {
      actor,
      won: false,
      outcome: r.error?.hint || "ERROR",
      message: r.error?.message,
      ms,
    };
  const t = r.data as Traced;
  const judged: Judged = t.ok
    ? judge(t)
    : {
        won: false,
        outcome: t.code || "ERROR",
        message: t.message ?? undefined,
      };
  return { actor, ...judged, raw: t, ms };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
/** Database clock times, relative to the first request that reached it. */
export function withTraces(pending: Pending[]): LabAttempt[] {
  const starts = pending.flatMap((p) => (p.raw ? [p.raw.startedMs] : []));
  const t0 = starts.length ? Math.min(...starts) : 0;
  return pending.map(({ raw, ...a }) => ({
    ...a,
    trace: raw
      ? {
          pid: raw.pid,
          xid: raw.xid,
          at: round2(raw.finishedMs - t0),
          dbMs: round2(raw.finishedMs - raw.startedMs),
        }
      : undefined,
  }));
}

/**
 * Starts a run through the visitor's budget (lab_begin_visitor). Returns the
 * run, or the response to send when the database refused: 429 for a busy lab
 * or a spent budget (with the seconds to wait), 400 otherwise.
 */
export async function beginRun(
  admin: Admin,
  request: NextRequest,
  scenario: string,
  bots: number,
): Promise<
  | { response: NextResponse }
  | { runId: string; seats: LabSeat[]; quota: LabQuota }
> {
  const begin = await admin.rpc("lab_begin_visitor", {
    p_visitor: visitorId(request, process.env.SUPABASE_SECRET_KEY!),
    p_scenario: scenario,
    p_bots: bots,
  });
  if (begin.error) {
    const { hint, message, details } = begin.error;
    // LAB_LIMIT carries the seconds until the visitor's next run.
    const retryAfter =
      hint === "LAB_LIMIT" ? Math.max(1, Number(details) || 60) : undefined;
    return {
      response: json(
        hint === "LAB_BUSY" || hint === "LAB_LIMIT" ? 429 : 400,
        { code: hint || "INVALID_REQUEST", message, retryAfter },
        retryAfter ? { "retry-after": String(retryAfter) } : {},
      ),
    };
  }
  return begin.data as { runId: string; seats: LabSeat[]; quota: LabQuota };
}

/** The admin client, or the 503 to send when the server has no key. */
export function adminOr503(
  create: () => Admin,
): { admin: Admin } | { response: NextResponse } {
  try {
    return { admin: create() };
  } catch (error) {
    return {
      response: json(503, {
        code: "INVALID_REQUEST",
        message:
          error instanceof Error ? error.message : "The lab is not configured.",
      }),
    };
  }
}
