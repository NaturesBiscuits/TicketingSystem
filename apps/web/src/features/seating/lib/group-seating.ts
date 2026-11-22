// Group seating: finds seats for a party that sit together, or as close
// together as the free seats allow.
//
// These are pure functions over the seat map the browser already has. They
// only suggest: the database still decides every hold, all or nothing, so a
// stale suggestion can fail (and the fan gets fresh options) but it can never
// split a group or hold half of one.
import type { EventSeat, Venue } from "@/types/domain";
import { money } from "@/lib/utils";
import { MAX_SEATS } from "@/constants/booking";

/**
 * How together a set of seats is, best first:
 * - ROW: side by side in one row, no gaps.
 * - STACKED: unbroken runs in consecutive rows of one section, one behind the
 *   other (each run overlaps the one in front).
 * - NEARBY: anything else; ranked by how spread out the seats are.
 */
export type PlanKind = "ROW" | "STACKED" | "NEARBY";

export interface LayoutRow {
  key: string;
  sectionId: string;
  sectionName: string;
  /** Position of the row within its section, front first. */
  index: number;
  label: string;
  /** Rows from the stage, counting a walkway between sections. */
  y: number;
  cells: LayoutCell[];
}
export interface LayoutCell {
  seat: EventSeat;
  row: LayoutRow;
  /** Position in the row, left to right. */
  col: number;
  /** Seats from the middle of the row (rows are drawn centred). */
  x: number;
}
export interface SeatLayout {
  rows: LayoutRow[];
  cells: Map<string, LayoutCell>;
}

/** One row back costs as much as 1.5 seats along: rows split a group more. */
const ROW_COST = 1.5;
/** The walkway between two sections, in rows. */
const WALKWAY = 1;
/** Stacked groups use at most this many rows; beyond it, "nearby" ranks them. */
const MAX_STACK = 4;

const isFree = (c: LayoutCell) => c.seat.status === "AVAILABLE";
const gap = (a: LayoutCell, b: LayoutCell) =>
  Math.abs(a.x - b.x) + ROW_COST * Math.abs(a.row.y - b.row.y);

/**
 * The seat map as geometry: rows front to back (in the venue's section and
 * row order), seats left to right, each with a centred x so rows of different
 * widths line up the way the map draws them.
 */
export function buildLayout(
  venue: Pick<Venue, "sections">,
  seats: EventSeat[],
): SeatLayout {
  const bySection = new Map<string, Map<string, EventSeat[]>>();
  for (const s of seats) {
    const rows = bySection.get(s.seat.sectionId) ?? new Map();
    bySection.set(s.seat.sectionId, rows);
    rows.set(s.seat.row, [...(rows.get(s.seat.row) ?? []), s]);
  }
  const listed = venue.sections.map((s) => s.id);
  const sectionIds = [
    ...listed,
    ...[...bySection.keys()].filter((id) => !listed.includes(id)),
  ];
  const rows: LayoutRow[] = [];
  const cells = new Map<string, LayoutCell>();
  let y = 0;
  for (const sectionId of sectionIds) {
    const seatRows = bySection.get(sectionId);
    if (!seatRows) continue;
    const section = venue.sections.find((s) => s.id === sectionId);
    const order = section?.rows ?? [];
    const labels = [
      ...order.filter((label) => seatRows.has(label)),
      ...[...seatRows.keys()].filter((label) => !order.includes(label)).sort(),
    ];
    if (rows.length) y += WALKWAY;
    labels.forEach((label, index) => {
      const sorted = [...seatRows.get(label)!].sort(
        (a, b) =>
          a.seat.number - b.seat.number || a.seatId.localeCompare(b.seatId),
      );
      const row: LayoutRow = {
        key: `${sectionId}:${label}`,
        sectionId,
        sectionName: section?.name ?? sorted[0].sectionName,
        index,
        label,
        y,
        cells: [],
      };
      row.cells = sorted.map((seat, col) => ({
        seat,
        row,
        col,
        x: col - (sorted.length - 1) / 2,
      }));
      for (const cell of row.cells) cells.set(cell.seat.seatId, cell);
      rows.push(row);
      y += 1;
    });
  }
  return { rows, cells };
}

export interface SeatPlan {
  /** Front row first, then left to right. */
  seats: EventSeat[];
  kind: PlanKind;
  /** How many rows the group uses. */
  rows: number;
  /** Lower is better. */
  score: number;
}

export interface PlanRequest {
  /** How many seats the party needs (1 to 8). */
  size: number;
  /** Seats every plan must contain: the ones the fan still has. */
  include?: string[];
  /** Where the fan wanted to sit. Without it, plans rank front and centre. */
  near?: string[];
  /** seatId -> fans who have it selected right now: avoided when possible. */
  contested?: Record<string, number>;
  /** Only this section (seats in `include` are always allowed). */
  sectionId?: string;
  /** Only plans of these kinds. */
  kinds?: PlanKind[];
  /** At most this many plans (default 5). */
  limit?: number;
  /** Each plan shares no seat with a better one, for "try another". */
  distinct?: boolean;
}

/** Every k-part split of n, e.g. 5 in 2 rows: 1+4, 2+3, 3+2, 4+1. */
function compositions(n: number, k: number): number[][] {
  if (k === 1) return [[n]];
  const out: number[][] = [];
  for (let first = 1; first <= n - k + 1; first++)
    for (const rest of compositions(n - first, k - 1))
      out.push([first, ...rest]);
  return out;
}

const centre = (run: LayoutCell[]) => (run[0].x + run[run.length - 1].x) / 2;
export const planKey = (seats: { seatId: string }[]) =>
  seats
    .map((s) => s.seatId)
    .sort()
    .join(",");

/**
 * Ranked seat plans for a party: side by side in one row first, then one row
 * behind the other, then as close together as the free seats allow. Plans
 * near `near` (or front and centre) rank higher, as do plans at the fan's
 * original price and plans no other fan is eyeing. If fewer seats are free
 * than the party needs, plans use every seat that is left.
 */
export function findGroupPlans(
  layout: SeatLayout,
  request: PlanRequest,
): SeatPlan[] {
  const contested = request.contested ?? {};
  const include = (request.include ?? [])
    .map((id) => layout.cells.get(id))
    .filter((c): c is LayoutCell => !!c && isFree(c));
  const included = new Set(include);
  const rows = layout.rows.filter(
    (r) =>
      !request.sectionId ||
      r.sectionId === request.sectionId ||
      r.cells.some((c) => included.has(c)),
  );
  const free = rows.flatMap((r) => r.cells.filter(isFree));
  const size = Math.max(
    include.length,
    Math.min(Math.floor(request.size), MAX_SEATS, free.length),
  );
  if (size < 1) return [];

  // Where the fan wanted to be: the middle of their original seats.
  const wanted = (request.near ?? [])
    .map((id) => layout.cells.get(id))
    .filter((c): c is LayoutCell => !!c);
  const anchor = wanted.length
    ? {
        x: wanted.reduce((sum, c) => sum + c.x, 0) / wanted.length,
        y: wanted.reduce((sum, c) => sum + c.row.y, 0) / wanted.length,
        price: wanted.reduce((sum, c) => sum + c.seat.price, 0) / wanted.length,
        sectionId: wanted[0].row.sectionId,
      }
    : null;
  /** How far a spot is from where the fan wanted to sit (or from the best seats). */
  const place = (x: number, y: number) =>
    anchor
      ? Math.abs(x - anchor.x) + ROW_COST * Math.abs(y - anchor.y)
      : y * 3 + Math.abs(x);

  const score = (cells: LayoutCell[]): SeatPlan => {
    const sorted = [...cells].sort((a, b) => a.row.y - b.row.y || a.x - b.x);
    const runs: LayoutCell[][] = [];
    for (const c of sorted) {
      const last = runs[runs.length - 1];
      if (last && last[0].row === c.row) last.push(c);
      else runs.push([c]);
    }
    const unbroken = runs.every((run) =>
      run.every((c, i) => i === 0 || c.col === run[i - 1].col + 1),
    );
    const stacked =
      unbroken &&
      runs.length > 1 &&
      runs.every((run, i) => {
        if (i === 0) return true;
        const front = runs[i - 1];
        return (
          run[0].row.sectionId === front[0].row.sectionId &&
          run[0].row.index === front[0].row.index + 1 &&
          run[0].x <= front[front.length - 1].x &&
          front[0].x <= run[run.length - 1].x
        );
      });
    const kind: PlanKind =
      unbroken && runs.length === 1 ? "ROW" : stacked ? "STACKED" : "NEARBY";

    let total = 0;
    if (kind === "STACKED") {
      const lengths = runs.map((r) => r.length);
      total += 40 + 15 * (runs.length - 2);
      for (let i = 1; i < runs.length; i++)
        total += 4 * Math.abs(centre(runs[i]) - centre(runs[i - 1]));
      total += 3 * (Math.max(...lengths) - Math.min(...lengths));
    } else if (kind === "NEARBY") {
      let pairs = 0;
      let spread = 0;
      for (let i = 0; i < sorted.length; i++)
        for (let j = i + 1; j < sorted.length; j++) {
          spread += gap(sorted[i], sorted[j]);
          pairs++;
        }
      total += 120 + 6 * (pairs ? spread / pairs : 0);
    }
    const cx = sorted.reduce((sum, c) => sum + c.x, 0) / sorted.length;
    const cy = sorted.reduce((sum, c) => sum + c.row.y, 0) / sorted.length;
    total += anchor ? 4 * place(cx, cy) : place(cx, cy);
    if (anchor) {
      const price =
        sorted.reduce((sum, c) => sum + c.seat.price, 0) / sorted.length;
      if (anchor.price > 0) total += 30 * Math.abs(price / anchor.price - 1);
      if (sorted.some((c) => c.row.sectionId !== anchor.sectionId)) total += 6;
    }
    for (const c of sorted) if (contested[c.seat.seatId]) total += 12;
    return {
      seats: sorted.map((c) => c.seat),
      kind,
      rows: runs.length,
      score: Math.round(total * 1000) / 1000,
    };
  };

  const found = new Map<string, SeatPlan>();
  const consider = (cells: LayoutCell[] | null) => {
    if (!cells || cells.length !== size) return;
    if (include.some((c) => !cells.includes(c))) return;
    const key = planKey(cells.map((c) => c.seat));
    if (found.has(key)) return;
    const plan = score(cells);
    if (!request.kinds || request.kinds.includes(plan.kind))
      found.set(key, plan);
  };

  // Unbroken runs of `length` free seats in a row that keep the row's
  // included seats.
  const runCache = new Map<string, LayoutCell[][]>();
  const runsIn = (row: LayoutRow, length: number) => {
    const key = `${row.key}|${length}`;
    const cached = runCache.get(key);
    if (cached) return cached;
    const must = include.filter((c) => c.row === row);
    const out: LayoutCell[][] = [];
    for (let start = 0; start + length <= row.cells.length; start++) {
      const run = row.cells.slice(start, start + length);
      if (
        run.every(isFree) &&
        must.every((c) => c.col >= start && c.col < start + length)
      )
        out.push(run);
    }
    runCache.set(key, out);
    return out;
  };
  const includeRows = new Set(include.map((c) => c.row));

  // 1. Side by side in one row.
  for (const row of rows)
    if (
      includeRows.size === 0 ||
      (includeRows.size === 1 && includeRows.has(row))
    )
      for (const run of runsIn(row, size)) consider(run);

  // 2. One row behind the other: k consecutive rows of a section, each with
  //    an unbroken run, lined up on a shared centre.
  for (let k = 2; k <= Math.min(MAX_STACK, size); k++)
    for (let i = 0; i + k <= rows.length; i++) {
      const band = rows.slice(i, i + k);
      if (
        band.some(
          (r, j) =>
            r.sectionId !== band[0].sectionId || r.index !== band[0].index + j,
        ) ||
        [...includeRows].some((r) => !band.includes(r))
      )
        continue;
      for (const parts of compositions(size, k)) {
        const options = band.map((r, j) => runsIn(r, parts[j]));
        if (options.some((o) => !o.length)) continue;
        for (const centreRun of options[0]) {
          const c = centre(centreRun);
          consider(
            options.flatMap((o) =>
              o.reduce((best, run) =>
                Math.abs(centre(run) - c) < Math.abs(centre(best) - c)
                  ? run
                  : best,
              ),
            ),
          );
        }
      }
    }

  // 3. As close together as possible: grow a group from a seed by always
  //    adding the free seat nearest to it.
  const grow = (start: LayoutCell[]) => {
    const group = [...start];
    const inGroup = new Set(group);
    while (group.length < size) {
      let best: LayoutCell | null = null;
      let bestGap = Infinity;
      let bestPlace = Infinity;
      for (const c of free) {
        if (inGroup.has(c)) continue;
        let d = Infinity;
        for (const g of group) d = Math.min(d, gap(c, g));
        const p = place(c.x, c.row.y);
        if (d < bestGap || (d === bestGap && p < bestPlace)) {
          best = c;
          bestGap = d;
          bestPlace = p;
        }
      }
      if (!best) return null;
      group.push(best);
      inGroup.add(best);
    }
    return group;
  };
  const distanceTo = (c: LayoutCell) =>
    include.length
      ? Math.min(...include.map((i) => gap(c, i)))
      : place(c.x, c.row.y);
  const seeds = free
    .filter((c) => !included.has(c))
    .sort((a, b) => distanceTo(a) - distanceTo(b))
    .slice(0, include.length ? 24 : 60);
  if (include.length) consider(grow(include));
  for (const seed of seeds) consider(grow([...include, seed]));

  const ranked = [...found.values()].sort(
    (a, b) =>
      a.score - b.score || planKey(a.seats).localeCompare(planKey(b.seats)),
  );
  const limit = request.limit ?? 5;
  if (!request.distinct) return ranked.slice(0, limit);
  const picked: SeatPlan[] = [];
  const used = new Set<string>();
  for (const plan of ranked) {
    if (picked.length >= limit) break;
    if (plan.seats.some((s) => used.has(s.seatId))) continue;
    picked.push(plan);
    for (const s of plan.seats) used.add(s.seatId);
  }
  return picked;
}

export const seatLabel = (s: Pick<EventSeat, "seat">) =>
  `Row ${s.seat.row} · Seat ${s.seat.number}`;

/**
 * Seats as people read them: "Row C · Seats 3–6; Row D · Seat 4". With
 * `sections`, the section name leads each new section:
 * "Floor · Row C · Seats 1, 4; Row D · Seats 2–3".
 */
export function seatRanges(
  seats: Pick<EventSeat, "seat" | "sectionName">[],
  { sections = false } = {},
): string {
  const rows = new Map<
    string,
    { section: string; row: string; numbers: number[] }
  >();
  for (const s of seats) {
    const key = `${s.seat.sectionId}:${s.seat.row}`;
    const row = rows.get(key) ?? {
      section: s.sectionName,
      row: s.seat.row,
      numbers: [],
    };
    row.numbers.push(s.seat.number);
    rows.set(key, row);
  }
  let lastSection: string | null = null;
  return [...rows.values()]
    .map(({ section, row, numbers }) => {
      const sorted = [...numbers].sort((a, b) => a - b);
      const spans: string[] = [];
      for (let i = 0; i < sorted.length; i++) {
        let j = i;
        while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
        spans.push(i === j ? `${sorted[i]}` : `${sorted[i]}–${sorted[j]}`);
        i = j;
      }
      const lead = sections && section !== lastSection ? `${section} · ` : "";
      lastSection = section;
      const plural = sorted.length > 1 ? "Seats" : "Seat";
      return `${lead}Row ${row} · ${plural} ${spans.join(", ")}`;
    })
    .join("; ");
}

/** "4 seats side by side", "6 seats, one row behind the other", … */
export function describePlan(plan: Pick<SeatPlan, "kind" | "rows" | "seats">) {
  const n = plan.seats.length;
  if (n === 1) return "1 seat";
  if (plan.kind === "ROW") return `${n} seats side by side`;
  if (plan.kind === "STACKED")
    return plan.rows === 2
      ? `${n} seats, one row behind the other`
      : `${n} seats over ${plan.rows} rows, one behind the other`;
  return `${n} seats, as close together as possible`;
}

export type RegroupChoiceId = "keep" | "together" | "closest" | "fewer";
export interface RegroupChoice {
  /** Unique within one regroup (single seats get several "closest" choices). */
  key: string;
  id: RegroupChoiceId;
  title: string;
  /** Which seats, e.g. "Floor · Row A · Seats 3–4". */
  seatsText: string;
  /** What changes for the fan: seats added, the price. */
  note: string;
  plan: SeatPlan;
  recommended: boolean;
}
export interface Regroup {
  /** Seats the fan meant to book. */
  wanted: number;
  lost: EventSeat[];
  kept: EventSeat[];
  /** Seats the party is missing because fewer are free than it needs. */
  short: number;
  choices: RegroupChoice[];
}

const kindRank: Record<PlanKind, number> = { ROW: 0, STACKED: 1, NEARBY: 2 };
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Where a seat is, said from where the fan wanted to sit. */
function relation(layout: SeatLayout, seat: EventSeat, from: EventSeat) {
  const a = layout.cells.get(seat.seatId);
  const b = layout.cells.get(from.seatId);
  if (!a || !b) return "Nearby";
  if (a.row.sectionId !== b.row.sectionId) return `In ${a.row.sectionName}`;
  const rows = a.row.index - b.row.index;
  if (rows === 0) {
    const along = Math.abs(a.col - b.col);
    return `Same row, ${count(along, "seat")} along`;
  }
  return `${count(Math.abs(rows), "row")} ${rows < 0 ? "closer to the stage" : "further back"}`;
}

/**
 * Some of a fan's seats were taken by someone else. Builds the choices shown
 * before anything is held:
 * - keep: the seats they still have, plus the free seats that keep the group
 *   closest together (ideally right next to them);
 * - together: the whole party side by side somewhere else, near where they
 *   wanted to sit (or one row behind the other if no row has room);
 * - closest: the tightest group near their spot, if it differs. A fan who
 *   wanted one seat gets the three closest free seats instead;
 * - fewer: just buy the seats that are still available.
 */
export function planRegroup(
  layout: SeatLayout,
  {
    lostIds,
    keptIds,
    contested = {},
  }: {
    lostIds: string[];
    keptIds: string[];
    contested?: Record<string, number>;
  },
): Regroup {
  const seatOf = (id: string) => layout.cells.get(id)?.seat;
  const lost = lostIds.map(seatOf).filter((s): s is EventSeat => !!s);
  const kept = keptIds
    .map(seatOf)
    .filter((s): s is EventSeat => !!s && s.status === "AVAILABLE");
  const wanted = Math.min(MAX_SEATS, lost.length + kept.length);
  const freeCount = layout.rows.reduce(
    (sum, r) => sum + r.cells.filter(isFree).length,
    0,
  );
  const short = Math.max(0, wanted - freeCount);
  const size = wanted - short;
  const near = [...kept, ...lost].map((s) => s.seatId);
  const base = { size, near, contested, limit: 1 };
  const originalPrice = [...kept, ...lost]
    .slice(0, size)
    .reduce((sum, s) => sum + s.price, 0);

  const priceNote = (plan: SeatPlan) => {
    const total = plan.seats.reduce((sum, s) => sum + s.price, 0);
    if (short) return `${money(total)} in total.`;
    const delta = total - originalPrice;
    return delta === 0
      ? `Same price as your original ${wanted === 1 ? "seat" : "seats"}.`
      : `${money(Math.abs(delta))} ${delta > 0 ? "more" : "less"} in total.`;
  };
  const choices: RegroupChoice[] = [];
  // A suggestion that is just the seats they still have is "fewer", below.
  const seen = new Set([planKey(kept)]);
  const add = (
    id: RegroupChoiceId,
    plan: SeatPlan | undefined,
    title: string,
    note: string,
  ) => {
    if (!plan || seen.has(planKey(plan.seats))) return;
    seen.add(planKey(plan.seats));
    choices.push({
      key: choices.some((c) => c.id === id) ? `${id}-${choices.length}` : id,
      id,
      title,
      seatsText: seatRanges(plan.seats, { sections: true }),
      note,
      plan,
      recommended: false,
    });
  };

  const keptSeatIds = kept.map((s) => s.seatId);
  const yours = kept.length === 1 ? "seat" : "seats";

  // 1. Keep what they have; add the seats that keep the group tightest.
  if (kept.length && size > kept.length) {
    const plan = findGroupPlans(layout, { ...base, include: keptSeatIds })[0];
    if (plan) {
      const added = plan.seats.filter((s) => !keptSeatIds.includes(s.seatId));
      const more = added.length === 1 ? "seat" : "seats";
      const title =
        plan.kind === "ROW"
          ? `Keep your ${yours} and sit together`
          : plan.kind === "STACKED"
            ? `Keep your ${yours}, add ${more} one row apart`
            : `Keep your ${yours}, add the closest free ${more}`;
      add("keep", plan, title, `Adds ${seatRanges(added)}. ${priceNote(plan)}`);
    }
  }
  // 2. Everyone together, somewhere near where they wanted to sit.
  if (size > 1) {
    const together =
      findGroupPlans(layout, { ...base, kinds: ["ROW"] })[0] ??
      findGroupPlans(layout, { ...base, kinds: ["STACKED"] })[0];
    if (together)
      add(
        "together",
        together,
        together.kind === "ROW"
          ? "Move everyone side by side"
          : "Move everyone, one row behind the other",
        `The nearest ${together.kind === "ROW" ? "row" : "rows"} with room for your whole group. ${priceNote(together)}`,
      );
  }
  // 3. The tightest group near their spot, whatever its shape. One seat:
  //    the three closest free seats, each said from the seat they lost.
  if (size === 1 && lost.length === 1 && !kept.length) {
    const singles = findGroupPlans(layout, {
      ...base,
      limit: 3,
      distinct: true,
    });
    for (const plan of singles)
      add(
        "closest",
        plan,
        relation(layout, plan.seats[0], lost[0]),
        priceNote(plan),
      );
  } else {
    const closest = findGroupPlans(layout, base)[0];
    if (closest)
      add(
        "closest",
        closest,
        size === 1 ? "The closest free seat" : "Stay close to your spot",
        `${describePlan(closest)}. ${priceNote(closest)}`,
      );
  }

  // The most together option is recommended; ties go to the earlier choice,
  // which keeps more of what the fan picked.
  let recommended: RegroupChoice | undefined;
  for (const c of choices)
    if (!recommended || kindRank[c.plan.kind] < kindRank[recommended.plan.kind])
      recommended = c;

  // 4. Carry on with only the seats they still have.
  const fewer = kept.length
    ? findGroupPlans(layout, {
        size: kept.length,
        include: keptSeatIds,
        limit: 1,
      })[0]
    : undefined;
  if (fewer) {
    const missing = wanted - kept.length;
    choices.push({
      key: "fewer",
      id: "fewer",
      title: `Buy only the ${kept.length === 1 ? "seat" : `${kept.length} seats`} still available`,
      seatsText: seatRanges(fewer.seats, { sections: true }),
      note: `${missing === 1 ? "1 person" : `${missing} people`} in your group would need to book separately.`,
      plan: fewer,
      recommended: false,
    });
  }
  recommended ??= choices[0];
  if (recommended) recommended.recommended = true;
  return { wanted, lost, kept, short, choices };
}
