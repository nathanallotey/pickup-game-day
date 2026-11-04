import { HEIGHT_BALANCE_DENOMINATOR, HEIGHT_BALANCE_NUMERATOR } from "./constants";
import { shuffle } from "./random";
import type { Rng } from "./types";

export type TeamPlayer = { id: string; heightIn: number | null };

export type FirstTeams = {
  mode: "height" | "random";
  teamA: string[];
  teamB: string[];
};

/** How many players need a height before teams are balanced by height (7 of 10, 6 of 8). */
export function heightsRequired(playerCount: number): number {
  return Math.ceil((playerCount * HEIGHT_BALANCE_NUMERATOR) / HEIGHT_BALANCE_DENOMINATOR);
}

export function shouldBalanceByHeight(players: readonly TeamPlayer[]): boolean {
  const withHeight = players.filter((player) => player.heightIn !== null).length;
  return withHeight >= heightsRequired(players.length);
}

/** Players without a height count as the average of those who entered one. */
export function fillMissingHeights(players: readonly TeamPlayer[]): { id: string; heightIn: number }[] {
  const known = players.flatMap((player) => (player.heightIn === null ? [] : [player.heightIn]));
  const average = known.length === 0 ? 0 : known.reduce((sum, h) => sum + h, 0) / known.length;
  return players.map((player) => ({ id: player.id, heightIn: player.heightIn ?? average }));
}

/** Pick order A, B, B, A, A, B, B, A, … for the i-th pick (0-based). */
export function snakeTeam(pickIndex: number): "A" | "B" {
  const round = Math.floor(pickIndex / 2);
  const firstInRound = pickIndex % 2 === 0;
  return (round % 2 === 0) === firstInRound ? "A" : "B";
}

/**
 * First game's teams. Height-balanced snake draft (tallest first) when enough
 * players entered a height, otherwise random halves. Ties in height are broken
 * at random so the same people don't always land together.
 */
export function makeFirstTeams(players: readonly TeamPlayer[], rng: Rng): FirstTeams {
  if (players.length === 0 || players.length % 2 !== 0) {
    throw new Error(`Need an even number of players to make teams, got ${players.length}`);
  }

  if (shouldBalanceByHeight(players)) {
    const sorted = shuffle(fillMissingHeights(players), rng).sort((a, b) => b.heightIn - a.heightIn);
    const teams: FirstTeams = { mode: "height", teamA: [], teamB: [] };
    sorted.forEach((player, index) => {
      (snakeTeam(index) === "A" ? teams.teamA : teams.teamB).push(player.id);
    });
    return teams;
  }

  const shuffled = shuffle(
    players.map((player) => player.id),
    rng,
  );
  const half = shuffled.length / 2;
  return { mode: "random", teamA: shuffled.slice(0, half), teamB: shuffled.slice(half) };
}
