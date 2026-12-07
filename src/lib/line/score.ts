/**
 * Keeping score for the game on court. Pure.
 */
import { MAX_SCORE } from "./constants";
import type { Result } from "./types";

export type Score = { scoreA: number; scoreB: number };
export type ScoreError = "invalid_score";

/** Each side's score is a whole number from 0 to 999. */
export function validateScore(score: Score): Result<Score, ScoreError> {
  const ok = (value: number) => Number.isInteger(value) && value >= 0 && value <= MAX_SCORE;
  return ok(score.scoreA) && ok(score.scoreB) ? { ok: true, value: score } : { ok: false, error: "invalid_score" };
}

/** Add points to one side (a basket, or −1 to fix a mistake), never below 0 or above the max. */
export function addPoints(score: Score, side: "A" | "B", points: number): Score {
  const clamp = (value: number) => Math.min(MAX_SCORE, Math.max(0, value));
  return side === "A"
    ? { scoreA: clamp(score.scoreA + points), scoreB: score.scoreB }
    : { scoreA: score.scoreA, scoreB: clamp(score.scoreB + points) };
}

/** Which side is ahead, or null if tied / no score kept. */
export function scoreLeader(score: { scoreA: number | null; scoreB: number | null }): "A" | "B" | null {
  if (score.scoreA === null || score.scoreB === null || score.scoreA === score.scoreB) return null;
  return score.scoreA > score.scoreB ? "A" : "B";
}

/** "21–18", or null if no score was kept. */
export function formatScore(score: { scoreA: number | null; scoreB: number | null }): string | null {
  if (score.scoreA === null || score.scoreB === null) return null;
  return `${score.scoreA}–${score.scoreB}`;
}
