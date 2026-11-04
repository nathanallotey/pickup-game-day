import { ROSTER_SIZE } from "./constants";
import type { LineEntry } from "./types";

/** A Yes entry that is actually on the line (guests only count while their host is). */
export type RankedEntry = LineEntry & { response: "yes"; lineKey: Date };

export type LineSplit = {
  /** Everyone on the line, first come first priority. */
  ranked: RankedEntry[];
  /** The first `rosterSize`: they're in. */
  inLine: RankedEntry[];
  /** Everyone after the first `rosterSize`, in order. */
  waiting: RankedEntry[];
  count: number;
  /** How many more Yes votes are needed to confirm (0 once confirmed). */
  needed: number;
  isConfirmed: boolean;
};

function isOnLine(entry: LineEntry): entry is RankedEntry {
  return entry.response === "yes" && entry.lineKey !== null;
}

function isGuest(entry: LineEntry): boolean {
  return entry.hostEntryId !== null;
}

/**
 * Order: when they said Yes. On an exact tie (a guest added in the same
 * moment as their host's sign-up) players come before guests, then by id
 * so the order is always deterministic.
 */
function compareLine(a: RankedEntry, b: RankedEntry): number {
  const byTime = a.lineKey.getTime() - b.lineKey.getTime();
  if (byTime !== 0) return byTime;
  const byGuest = Number(isGuest(a)) - Number(isGuest(b));
  if (byGuest !== 0) return byGuest;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Everyone who said Yes, ranked by when they said it. A guest whose host isn't on the line is left off. */
export function rankLine(entries: readonly LineEntry[]): RankedEntry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  return entries
    .filter(isOnLine)
    .filter((entry) => {
      if (entry.hostEntryId === null) return true;
      const host = byId.get(entry.hostEntryId);
      return host !== undefined && isOnLine(host);
    })
    .sort(compareLine);
}

/** Rank the line and split it into the first `rosterSize` (in) and the waiting list. */
export function splitLine(entries: readonly LineEntry[], rosterSize = ROSTER_SIZE): LineSplit {
  const ranked = rankLine(entries);
  const count = ranked.length;
  return {
    ranked,
    inLine: ranked.slice(0, rosterSize),
    waiting: ranked.slice(rosterSize),
    count,
    needed: Math.max(0, rosterSize - count),
    isConfirmed: count >= rosterSize,
  };
}

/** "7 of 10. Need 3 more to confirm." / "Confirmed. 12 in, 2 waiting." */
export function lineCountMessage(split: LineSplit, rosterSize = ROSTER_SIZE): string {
  if (!split.isConfirmed) {
    return `${split.count} of ${rosterSize}. Need ${split.needed} more to confirm.`;
  }
  const waiting = split.waiting.length;
  return waiting === 0
    ? `Confirmed. ${split.count} of ${rosterSize}.`
    : `Confirmed. ${rosterSize} in, ${waiting} waiting.`;
}
