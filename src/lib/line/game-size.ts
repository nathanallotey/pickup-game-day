/**
 * 5 on 5 or 4 on 4 (SPEC.md): games need 10 here; with 8 or 9 here, admins
 * may choose to run 4 on 4. Pure.
 */
import { REDUCED_ROSTER_MIN, ROSTER_SIZE } from "./constants";

export type SizeRules = { rosterSize: number; reducedRosterMin: number };
const defaults: SizeRules = { rosterSize: ROSTER_SIZE, reducedRosterMin: REDUCED_ROSTER_MIN };

/**
 * Team size for the next game given how many are here, or null if there
 * aren't enough to play. 4 on 4 only when the admin allowed it and fewer than
 * 10 are here; with 10+ here it's always 5 on 5.
 */
export function nextTeamSize(hereCount: number, allowFourOnFour: boolean, rules: SizeRules = defaults): number | null {
  if (hereCount >= rules.rosterSize) return rules.rosterSize / 2;
  if (allowFourOnFour && hereCount >= rules.reducedRosterMin) return rules.reducedRosterMin / 2;
  return null;
}

/** Should admins be offered "Run 4 on 4"? (8 or 9 here.) */
export function canOfferFourOnFour(hereCount: number, rules: SizeRules = defaults): boolean {
  return hereCount >= rules.reducedRosterMin && hereCount < rules.rosterSize;
}
