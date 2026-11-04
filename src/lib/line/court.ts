/**
 * Court rules for game day, built on the Phase 3 functions (makeFirstTeams,
 * rotate). Pure: no DB, no clock, no Math.random.
 *
 * Until "I'm here" check-in exists, the court line is seeded from the RSVP
 * line (see `courtQueue`). Check-in will replace that seeding with arrival order.
 */
import { seededRng } from "./random";
import { rotate, type Rotation } from "./rotation";
import { makeFirstTeams, type FirstTeams, type TeamPlayer } from "./teams";
import type { Rng } from "./types";

/** FNV-1a: a stable 32-bit number from a string. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Game 1 teams as shown on every phone before tip-off. Seeded by the game day
 * and who's in, so every phone (and the admin's Who Won? tap) sees the same
 * teams, and they only reshuffle if the confirmed 10 change.
 */
export function tentativeTeams(gameDayId: string, players: readonly TeamPlayer[]): FirstTeams {
  const ids = players.map((player) => player.id).sort();
  return makeFirstTeams(players, seededRng(hash(`${gameDayId}:${ids.join(",")}`)));
}

export type CourtEntry = {
  id: string;
  /** On the RSVP line (said Yes, and for a guest, their host too). */
  onLine: boolean;
  courtState: "waiting" | "on_court";
  /** Set when sent to the back of the line after a loss. */
  queueKey: Date | null;
  queueTiebreak: number;
  /** When they said Yes: the seed order until they first leave the court. */
  lineKey: Date | null;
};

/**
 * Who's waiting to play, in order. Sorted by `queueKey`, falling back to
 * `lineKey` (RSVP order) for anyone who hasn't played yet, then the random
 * tiebreak for losers sent back together.
 */
export function courtQueue(entries: readonly CourtEntry[]): string[] {
  const key = (entry: CourtEntry) => (entry.queueKey ?? entry.lineKey ?? new Date(8.64e15)).getTime();
  return entries
    .filter((entry) => entry.onLine && entry.courtState === "waiting")
    .sort((a, b) => key(a) - key(b) || a.queueTiebreak - b.queueTiebreak || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((entry) => entry.id);
}

export type NextGamePlan = Rotation & {
  /** Waiting players added to the winners because a winner left mid-session. */
  winnersTopUp: string[];
};

/**
 * After an admin taps the winner: winners stay on; the next `teamSize` from
 * the line play them (Phase 3 `rotate`). If a winner has left, the front of
 * the line fills their spot first.
 */
export function planNextGame({
  winners,
  losers,
  queue,
  teamSize,
  rng,
}: {
  winners: readonly string[];
  losers: readonly string[];
  queue: readonly string[];
  teamSize: number;
  rng: Rng;
}): NextGamePlan {
  const missing = Math.max(0, teamSize - winners.length);
  const winnersTopUp = queue.slice(0, missing);
  const rotation = rotate({
    winners: [...winners, ...winnersTopUp],
    losers,
    queue: queue.slice(missing),
    teamSize,
    rng,
  });
  return { ...rotation, winnersTopUp };
}
