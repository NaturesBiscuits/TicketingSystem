import type { EventSeat } from "@/types/domain";

/**
 * When seats a fan had selected are taken by someone else, suggest the nearest
 * free seat for each one: same section first, then fewest rows away, then
 * fewest seats along the row. Never suggests a seat twice or one already kept.
 */
export function suggestAlternatives(
  seats: EventSeat[],
  lostSeatIds: string[],
  keptSeatIds: string[],
): EventSeat[] {
  const rowOrder = new Map<string, number>();
  for (const s of seats) {
    const key = `${s.seat.sectionId}:${s.seat.row}`;
    if (!rowOrder.has(key)) rowOrder.set(key, rowOrder.size);
  }
  const position = (s: EventSeat) =>
    rowOrder.get(`${s.seat.sectionId}:${s.seat.row}`) ?? 0;
  const taken = new Set(keptSeatIds);
  const picks: EventSeat[] = [];
  for (const lostId of lostSeatIds) {
    const lost = seats.find((s) => s.seatId === lostId);
    if (!lost) continue;
    let best: EventSeat | undefined;
    let bestScore = Infinity;
    for (const candidate of seats) {
      if (candidate.status !== "AVAILABLE" || taken.has(candidate.seatId))
        continue;
      const score =
        (candidate.seat.sectionId === lost.seat.sectionId ? 0 : 10_000) +
        Math.abs(position(candidate) - position(lost)) * 100 +
        Math.abs(candidate.seat.number - lost.seat.number);
      if (score < bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    if (best) {
      picks.push(best);
      taken.add(best.seatId);
    }
  }
  return picks;
}

export const seatLabel = (s: Pick<EventSeat, "seat">) =>
  `Row ${s.seat.row} · Seat ${s.seat.number}`;
