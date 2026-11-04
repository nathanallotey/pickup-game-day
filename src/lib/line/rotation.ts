import { shuffle } from "./random";
import type { Rng } from "./types";

export type RotationInput = {
  /** The winning team. They stay on. */
  winners: readonly string[];
  /** The losing team. */
  losers: readonly string[];
  /** Waiting players in order (on game day: arrival order). Must not include winners or losers. */
  queue: readonly string[];
  /** Players per team for the next game (5, or 4 for 4 on 4). */
  teamSize: number;
  rng: Rng;
};

export type Rotation = {
  /** Winners, staying on. */
  stayOn: string[];
  /** Next team to play the winners: queue players first, then any pulled-back losers. */
  challengers: string[];
  /** Losers pulled back in because not enough people were waiting. */
  pulledBackLosers: string[];
  /** Losers not pulled back in, in the random order they join the end of the line. */
  losersToBack: string[];
  /** The waiting line after this rotation. */
  queueAfter: string[];
};

/**
 * Winner stays. The next `teamSize` waiting players play the winners. If not
 * enough are waiting, they all go in and the rest of the spots are filled at
 * random from the losers. Losers who aren't pulled back go to the end of the
 * line in random order.
 */
export function rotate({ winners, losers, queue, teamSize, rng }: RotationInput): Rotation {
  const fromQueue = queue.slice(0, teamSize);
  const spotsLeft = teamSize - fromQueue.length;
  const shuffledLosers = shuffle(losers, rng);
  const pulledBackLosers = shuffledLosers.slice(0, spotsLeft);
  const losersToBack = shuffledLosers.slice(spotsLeft);

  return {
    stayOn: [...winners],
    challengers: [...fromQueue, ...pulledBackLosers],
    pulledBackLosers,
    losersToBack,
    queueAfter: [...queue.slice(teamSize), ...losersToBack],
  };
}
