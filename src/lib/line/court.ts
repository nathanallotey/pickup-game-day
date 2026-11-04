/**
 * Court rules for game day, built on the Phase 3 functions (makeFirstTeams,
 * rotate). Pure: no DB, no clock, no Math.random.
 *
 * Only people who are here (checked in or marked present) are on the court
 * line, in arrival order: `queue_key` is set to the arrival time at check-in
 * and moved to the back when a loser is sent back.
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
  /** Checked in / marked present (and not a no-show). */
  present: boolean;
  courtState: "waiting" | "on_court";
  /** Arrival time, then reset when sent to the back of the line after a loss. */
  queueKey: Date | null;
  queueTiebreak: number;
  /** When they said Yes: only a fallback if a queue_key is somehow missing. */
  lineKey: Date | null;
};

/**
 * Who's here and waiting to play, in order: by `queueKey` (arrival time, or
 * when they were sent back), then the random tiebreak for losers sent back together.
 */
export function courtQueue(entries: readonly CourtEntry[]): string[] {
  const key = (entry: CourtEntry) => (entry.queueKey ?? entry.lineKey ?? new Date(8.64e15)).getTime();
  return entries
    .filter((entry) => entry.onLine && entry.present && entry.courtState === "waiting")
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
