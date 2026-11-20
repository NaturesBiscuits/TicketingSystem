// The read-only database terminal on /lab: turns one run's data into
// psql-style lines. Every value shown comes from the database (the traced
// lab functions, lab_snapshot and lab_finish); only the layout is ours.
import type { LabAttempt, LabRunResult, LabScenario } from "./lab";

export type TermKind = "prompt" | "out" | "ok" | "err" | "note";
export interface TermLine {
  kind: TermKind;
  text: string;
  /** Table lines keep their columns (they scroll sideways); others wrap. */
  table?: boolean;
}

export const PROMPT = "ticketing=> ";

/** What each racing request calls, and what that calls in turn. */
const calls: Record<LabScenario, [string, string]> = {
  "same-seat": [
    "select public.lab_reserve_traced(:run, :bot, '{A1}');",
    "public.reserve_seats(:sandbox, '{A1}') as lab bot :bot",
  ],
  overlap: [
    "select public.lab_reserve_traced(:run, :bot, :three_seats);",
    "public.reserve_seats(:sandbox, :three_seats) as lab bot :bot",
  ],
  webhooks: [
    "select public.lab_webhook_traced(:run, :payment, :delivery);",
    "public.complete_payment(:payment, 'APPROVED', ...)",
  ],
  door: [
    "select public.lab_scan_traced(:run, :ticket, :gate);",
    "ticketing_private.redeem_ticket(:sandbox, :pass_code, :gate)",
  ],
};

const invariants = [
  ["seats_in_two_holds", "seatsInTwoHolds"],
  ["partial_holds", "partialHolds"],
  ["extra_orders", "extraOrders"],
  ["duplicate_tickets", "duplicateTickets"],
  ["double_admissions", "doubleAdmissions"],
] as const;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const fmtMs = (n: number) => n.toFixed(2);

/** A psql-style table: header, separator, rows, "(n rows)". */
export function psqlTable(
  columns: string[],
  rows: string[][],
  rightAligned: number[] = [],
) {
  const widths = columns.map((c, i) =>
    Math.max(c.length, ...rows.map((r) => r[i].length)),
  );
  const line = (cells: string[]) =>
    " " +
    cells
      .map((v, i) =>
        rightAligned.includes(i) ? v.padStart(widths[i]) : v.padEnd(widths[i]),
      )
      .join(" | ")
      .trimEnd();
  return {
    head: [line(columns), widths.map((w) => "-".repeat(w + 2)).join("+")],
    body: rows.map(line),
    foot: `(${rows.length} row${rows.length === 1 ? "" : "s"})`,
  };
}

function pushTable(
  lines: TermLine[],
  table: ReturnType<typeof psqlTable>,
  rowKind: (i: number) => TermKind = () => "out",
) {
  for (const text of table.head) lines.push({ kind: "out", text, table: true });
  table.body.forEach((text, i) =>
    lines.push({ kind: rowKind(i), text, table: true }),
  );
  lines.push({ kind: "out", text: table.foot }, { kind: "out", text: "" });
}

const resultText = (a: LabAttempt) =>
  [a.outcome, a.detail].filter(Boolean).join(" · ");

export function idleLines(): TermLine[] {
  return [
    { kind: "note", text: "-- Read-only. Nothing can be typed here." },
    { kind: "note", text: "-- Send the bots and every request shows up" },
    { kind: "note", text: "-- as Postgres answered it: the backend that" },
    { kind: "note", text: "-- served it (pid), its transaction (xid) and" },
    { kind: "note", text: "-- the database's own clock." },
  ];
}

export function runningLines(scenario: LabScenario, bots: number): TermLine[] {
  return [
    {
      kind: "prompt",
      text: `${PROMPT}select public.lab_begin('${scenario}', ${bots});`,
    },
    { kind: "note", text: `-- sending ${bots} requests at the same instant…` },
  ];
}

export function errorLines(message: string): TermLine[] {
  return [{ kind: "err", text: `ERROR:  ${message}` }];
}

export function transcript(r: LabRunResult): TermLine[] {
  const lines: TermLine[] = [];
  const prompt = (text: string) =>
    lines.push({ kind: "prompt", text: PROMPT + text });
  const note = (text: string) => lines.push({ kind: "note", text });
  const out = (text = "") => lines.push({ kind: "out", text });

  note(`-- run ${r.runId.slice(0, 8)} · ${r.scenario} · ${r.bots} at once`);
  prompt(`select public.lab_begin('${r.scenario}', ${r.bots});`);
  out(
    `lease taken · sandbox reset${r.seatCount ? ` · ${r.seatCount} seats free` : ""}`,
  );
  out();

  // The race, in the order Postgres finished each request.
  const [call, inner] = calls[r.scenario];
  note(`-- ${r.attempts.length} requests, each its own HTTP call and`);
  note("-- transaction, all sent at the same instant:");
  prompt(call);
  note(`--   calls ${inner}`);
  const race = [...r.attempts].sort(
    (a, b) => (a.trace?.at ?? Infinity) - (b.trace?.at ?? Infinity),
  );
  pushTable(
    lines,
    psqlTable(
      ["done +ms", "pid", "xid", "request", "result", "db ms"],
      race.map((a) => [
        a.trace ? fmtMs(a.trace.at) : "—",
        a.trace ? String(a.trace.pid) : "—",
        a.trace?.xid ?? "—",
        a.actor,
        resultText(a),
        a.trace ? fmtMs(a.trace.dbMs) : "—",
      ]),
      [0, 1, 2, 5],
    ),
    (i) => (race[i].won ? "ok" : "err"),
  );

  // Each distinct error the database raised, psql style, once.
  const raised = new Map<string, { code: string; n: number }>();
  for (const a of r.attempts)
    if (!a.won && a.message) {
      const seen = raised.get(a.message);
      raised.set(a.message, { code: a.outcome, n: (seen?.n ?? 0) + 1 });
    }
  for (const [message, { code, n }] of raised) {
    lines.push(
      { kind: "err", text: `ERROR:  ${message}` },
      { kind: "err", text: `HINT:  ${code}` },
    );
    note(
      `-- raised in ${plural(n, "transaction")}; their changes were rolled back.`,
    );
    out();
  }

  const traced = r.attempts.filter((a) => a.trace);
  if (traced.length) {
    const pids = new Set(traced.map((a) => a.trace!.pid)).size;
    const xids = new Set(traced.flatMap((a) => a.trace!.xid ?? [])).size;
    const last = Math.max(...traced.map((a) => a.trace!.at));
    note(
      `-- ${plural(traced.length, "request")} on ${plural(pids, "backend connection")},`,
    );
    note(
      `-- ${plural(xids, "separate transaction")}, all done within ${fmtMs(last)} ms.`,
    );
    out();
  }

  // The rows as the database stores them now.
  const snap = r.snapshot;
  if (snap) {
    note("-- the sandbox seats that are not free, as stored now:");
    prompt("select public.lab_snapshot(:run);");
    pushTable(
      lines,
      psqlTable(
        ["seat", "status", "holder"],
        snap.seats.map((s) => [s.seat, s.status, s.holder ?? ""]),
      ),
    );
    if (r.scenario === "webhooks") {
      note("-- orders for the sandbox, from the same snapshot:");
      pushTable(
        lines,
        psqlTable(
          ["order", "tickets"],
          snap.orders.map((o) => [o.order, String(o.tickets)]),
          [1],
        ),
      );
    }
    if (r.scenario === "door") {
      note("-- the door log, from the same snapshot:");
      pushTable(
        lines,
        psqlTable(
          ["gate", "result", "count"],
          snap.scans.map((s) => [s.gate, s.result, String(s.count)]),
          [2],
        ),
      );
    }
  }

  // The database's own audit.
  const v = r.verification;
  note("-- the database audits itself, records the run, frees the lease:");
  prompt("select public.lab_finish(:run, :summary);");
  pushTable(
    lines,
    psqlTable(
      ["invariant", "count"],
      invariants.map(([name, key]) => [name, String(v[key])]),
      [1],
    ),
    (i) => (Number(v[invariants[i][1]]) === 0 ? "ok" : "err"),
  );
  lines.push({
    kind: v.passed ? "ok" : "err",
    text: v.passed
      ? `PASSED · ${plural(v.violations, "violation")} · recorded on the scoreboard`
      : `FAILED · ${plural(v.violations, "violation")}`,
  });
  return lines;
}
