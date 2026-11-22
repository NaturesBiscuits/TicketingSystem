// Group seating race (Concurrency Lab, second tab): a crowd of fans, each
// booking for a party of 1 to 4, asks for overlapping seats at the same
// instant. The database holds each group whole or not at all. Every fan who
// is refused gets the seat planner's options (the same code as the booking
// pop-up), takes the best match, and races again, for up to three rounds.
//
// Pure functions shared by the server route (which drives the rounds against
// Postgres) and the page (which replays them).
import type { EventSeat } from "@/types/domain";
import {
  buildLayout,
  planRegroup,
  type PlanKind,
  type RegroupChoice,
  type RegroupChoiceId,
  type SeatLayout,
} from "@/features/seating/lib/group-seating";
import type {
  LabQuota,
  LabSeat,
  LabSnapshot,
  LabTrace,
  LabVerification,
} from "./lab";

export const MIN_FANS = 6;
export const MAX_FANS = 24;
export const DEFAULT_FANS = 16;
export const MAX_ROUNDS = 3;
/** The sandbox has one price; any value works for "same price" notes. */
const SANDBOX_PRICE = 100000;

export const clampFans = (value: unknown) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n)
    ? Math.min(MAX_FANS, Math.max(MIN_FANS, n))
    : DEFAULT_FANS;
};

/** One fan in the crowd: lab bot `fan`, booking `size` seats. */
export interface GroupFan {
  fan: number;
  size: number;
  /** The seats they pick first: side by side, near the front and centre. */
  wanted: string[];
}
/** One fan's request in one round, as Postgres answered it. */
export interface GroupAttempt {
  fan: number;
  seatIds: string[];
  won: boolean;
  /** HELD, SEAT_UNAVAILABLE, ... */
  outcome: string;
  message?: string;
  ms: number;
  trace?: LabTrace;
}
/** An option offered to a refused fan, as plain data. */
export interface GroupChoice {
  key: string;
  id: RegroupChoiceId;
  title: string;
  seatsText: string;
  note: string;
  recommended: boolean;
  kind: PlanKind;
  seatIds: string[];
}
/** What a refused fan is offered after a round, and what they take. */
export interface GroupOffer {
  fan: number;
  /** Seats they asked for that another fan now holds. */
  lostIds: string[];
  /** Seats they asked for that are still free. */
  keptIds: string[];
  choices: GroupChoice[];
  /** The choice they take (the best match), or null if nothing is left. */
  picked: string | null;
}
export interface GroupRound {
  round: number;
  attempts: GroupAttempt[];
  /** seatId -> fan holding it after this round, read from the database. */
  holders: Record<string, number>;
  offers: GroupOffer[];
}
export interface GroupSummary {
  fans: number;
  /** Fans holding seats at the end. */
  seated: number;
  /** ...of which with their whole party side by side in one row. */
  sideBySide: number;
  /** ...with their whole party, one row behind the other or close by. */
  closeBy: number;
  /** ...with fewer seats than their party (only when seats ran out). */
  fewer: number;
  unseated: number;
  rounds: number;
  /** Requests sent over all rounds (the lab's scoreboard counts these). */
  attempts: number;
  winners: number;
  p95Ms: number;
  elapsedMs: number;
}
export interface GroupRunResult {
  runId: string;
  fans: GroupFan[];
  seats: LabSeat[];
  rounds: GroupRound[];
  summary: GroupSummary;
  verification: LabVerification;
  quota?: LabQuota;
}

const rowsOf = (seats: LabSeat[]) => {
  const rows = new Map<string, LabSeat[]>();
  for (const s of seats) rows.set(s.row, [...(rows.get(s.row) ?? []), s]);
  for (const list of rows.values())
    list.sort((a, b) => Number(a.number) - Number(b.number));
  return [...rows.entries()].sort(([a], [b]) => a.localeCompare(b));
};

function weighted<T>(options: [T, number][], random: () => number): T {
  const total = options.reduce((sum, [, w]) => sum + w, 0);
  let roll = random() * total;
  for (const [value, w] of options) {
    roll -= w;
    if (roll < 0) return value;
  }
  return options[options.length - 1][0];
}

/**
 * The crowd: parties of 1 to 4 (pairs most often), each wanting seats side by
 * side, mostly in the front rows and near the middle, like real fans. That is
 * where they collide.
 */
export function pickFans(
  seats: LabSeat[],
  count: number,
  random: () => number = Math.random,
): GroupFan[] {
  const rows = rowsOf(seats);
  if (!rows.length) return [];
  const rowWeights = rows.map(([, list], i): [LabSeat[], number] => [
    list,
    1 / (i + 1.2),
  ]);
  return Array.from({ length: count }, (_, i) => {
    const size = weighted(
      [
        [1, 25],
        [2, 35],
        [3, 22],
        [4, 18],
      ],
      random,
    );
    const row = weighted(rowWeights, random);
    // Three rolls averaged: most fans aim for the middle of the row.
    const aim = ((random() + random() + random()) / 3) * (row.length - 1);
    const start = Math.min(
      Math.max(0, Math.round(aim - (size - 1) / 2)),
      Math.max(0, row.length - size),
    );
    return {
      fan: i + 1,
      size: Math.min(size, row.length),
      wanted: row.slice(start, start + size).map((s) => s.seatId),
    };
  });
}

/** Who holds which seat, from lab_snapshot ("A4" held by "bot 3"). */
export function holdersFrom(
  seats: LabSeat[],
  snapshot: Pick<LabSnapshot, "seats">,
): Record<string, number> {
  const byLabel = new Map(seats.map((s) => [`${s.row}${s.number}`, s.seatId]));
  const holders: Record<string, number> = {};
  for (const s of snapshot.seats) {
    const id = byLabel.get(s.seat);
    const fan = Number(s.holder?.replace(/^bot /, ""));
    if (id && Number.isInteger(fan) && fan > 0) holders[id] = fan;
  }
  return holders;
}

/** The sandbox as the seat planner sees it, given who holds what. */
export function sandboxLayout(
  seats: LabSeat[],
  holders: Record<string, number>,
): SeatLayout {
  const rows = rowsOf(seats);
  const eventSeats: EventSeat[] = seats.map((s) => ({
    id: s.seatId,
    eventId: "lab",
    seatId: s.seatId,
    status: holders[s.seatId] ? "HELD" : "AVAILABLE",
    price: SANDBOX_PRICE,
    sectionName: "Lab floor",
    seat: {
      id: s.seatId,
      venueId: "lab",
      sectionId: "lab",
      row: s.row,
      number: Number(s.number),
    },
  }));
  return buildLayout(
    {
      sections: [
        {
          id: "lab",
          name: "Lab floor",
          rows: rows.map(([row]) => row),
          seatsPerRow: Math.max(0, ...rows.map(([, list]) => list.length)),
          defaultPrice: SANDBOX_PRICE,
        },
      ],
    },
    eventSeats,
  );
}

export const toGroupChoice = (c: RegroupChoice): GroupChoice => ({
  key: c.key,
  id: c.id,
  title: c.title,
  seatsText: c.seatsText,
  note: c.note,
  recommended: c.recommended,
  kind: c.plan.kind,
  seatIds: c.plan.seats.map((s) => s.seatId),
});

/**
 * What a refused fan is offered: the booking pop-up's options, computed on the
 * seat map as it stands after the round. Simulated fans take the best match.
 */
export function offerFor(
  layout: SeatLayout,
  fan: number,
  asked: string[],
): GroupOffer {
  const free = (id: string) =>
    layout.cells.get(id)?.seat.status === "AVAILABLE";
  const lostIds = asked.filter((id) => !free(id));
  const keptIds = asked.filter(free);
  const choices = planRegroup(layout, { lostIds, keptIds }).choices.map(
    toGroupChoice,
  );
  return {
    fan,
    lostIds,
    keptIds,
    choices,
    picked: choices.find((c) => c.recommended)?.key ?? null,
  };
}

/** Rebuilds an offer's choices with seats from a layout, for the panel. */
export function choicesOn(
  layout: SeatLayout,
  offer: GroupOffer,
): RegroupChoice[] {
  return offer.choices.map((c) => ({
    key: c.key,
    id: c.id,
    title: c.title,
    seatsText: c.seatsText,
    note: c.note,
    recommended: c.recommended,
    plan: {
      kind: c.kind,
      rows: 0,
      score: 0,
      seats: c.seatIds
        .map((id) => layout.cells.get(id)?.seat)
        .filter((s): s is EventSeat => !!s),
    },
  }));
}

const percentile = (sorted: number[], p: number) =>
  sorted.length
    ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]
    : 0;

/** How the crowd ended up. */
export function summarizeGroups(
  fans: GroupFan[],
  rounds: GroupRound[],
  elapsedMs: number,
): GroupSummary {
  const size = new Map(fans.map((f) => [f.fan, f.size]));
  // The plan each fan raced with, to tell side by side from close by.
  const kinds = new Map<number, PlanKind>(
    fans.map((f) => [f.fan, "ROW" as PlanKind]),
  );
  for (const round of rounds)
    for (const offer of round.offers) {
      const pick = offer.choices.find((c) => c.key === offer.picked);
      if (pick) kinds.set(offer.fan, pick.kind);
    }
  let seated = 0;
  let sideBySide = 0;
  let closeBy = 0;
  let fewer = 0;
  for (const round of rounds)
    for (const a of round.attempts) {
      if (!a.won) continue;
      seated++;
      if (a.seatIds.length < (size.get(a.fan) ?? 0)) fewer++;
      else if (kinds.get(a.fan) === "ROW") sideBySide++;
      else closeBy++;
    }
  const attempts = rounds.flatMap((r) => r.attempts);
  const ms = attempts.map((a) => a.ms).sort((a, b) => a - b);
  return {
    fans: fans.length,
    seated,
    sideBySide,
    closeBy,
    fewer,
    unseated: fans.length - seated,
    rounds: rounds.length,
    attempts: attempts.length,
    winners: seated,
    p95Ms: Math.round(percentile(ms, 95)),
    elapsedMs: Math.round(elapsedMs),
  };
}
