/**
 * Game types and game size (SPEC.md). A game day is 3 on 3, 4 on 4 or 5 on 5;
 * it needs 2 × that many to confirm and to play. When fewer are here, admins
 * may run one size smaller (5 → 4 with 8 or 9 here, 4 → 3 with 6 or 7 here).
 * 3 on 3 has no smaller size. Pure.
 */
import { DEFAULT_TEAM_SIZE, MIN_TEAM_SIZE, TEAM_SIZES, type GameTeamSize } from "./constants";

export type SizeRules = { rosterSize: number; reducedRosterMin: number };

export function isGameTeamSize(value: number): value is GameTeamSize {
  return (TEAM_SIZES as readonly number[]).includes(value);
}

/** "5 on 5" */
export function gameTypeLabel(teamSize: number): string {
  return `${teamSize} on ${teamSize}`;
}

/** Roster size and the reduced-game minimum for a game type. */
export function sizeRulesFor(teamSize: number = DEFAULT_TEAM_SIZE): SizeRules {
  const rosterSize = teamSize * 2;
  const reducedRosterMin = teamSize > MIN_TEAM_SIZE ? (teamSize - 1) * 2 : rosterSize;
  return { rosterSize, reducedRosterMin };
}

const defaults = sizeRulesFor(DEFAULT_TEAM_SIZE);

/** Players per side when running smaller (4 in a 5-on-5 game day), or null for 3 on 3. */
export function reducedTeamSize(rules: SizeRules = defaults): number | null {
  return rules.reducedRosterMin < rules.rosterSize ? rules.reducedRosterMin / 2 : null;
}

/**
 * Team size for the next game given how many are here, or null if there
 * aren't enough to play. The smaller size only when the admin allowed it and
 * fewer than the full roster are here; with a full roster it's always full size.
 */
export function nextTeamSize(hereCount: number, allowFourOnFour: boolean, rules: SizeRules = defaults): number | null {
  if (hereCount >= rules.rosterSize) return rules.rosterSize / 2;
  if (allowFourOnFour && hereCount >= rules.reducedRosterMin) return rules.reducedRosterMin / 2;
  return null;
}

/** Should admins be offered "Run one size smaller"? (8 or 9 here for 5 on 5; 6 or 7 for 4 on 4; never for 3 on 3.) */
export function canOfferFourOnFour(hereCount: number, rules: SizeRules = defaults): boolean {
  return hereCount >= rules.reducedRosterMin && hereCount < rules.rosterSize;
}
