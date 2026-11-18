import type { SeatPresenceState } from "@/types/domain";

/**
 * Presence state (one entry per open seat map, each with the seat IDs that
 * viewer has selected) -> what this viewer should see. A viewer listed twice
 * (several metas for one key) counts once.
 */
export function summarizePresence(
  state: Record<string, { seats?: string[] }[]>,
  myKey: string,
): SeatPresenceState {
  const othersSelecting: Record<string, number> = {};
  for (const [key, metas] of Object.entries(state)) {
    if (key === myKey) continue;
    const seats = new Set(metas.flatMap((m) => m.seats ?? []));
    for (const seat of seats)
      othersSelecting[seat] = (othersSelecting[seat] ?? 0) + 1;
  }
  const keys = new Set(Object.keys(state));
  keys.add(myKey);
  return { viewers: keys.size, othersSelecting };
}
