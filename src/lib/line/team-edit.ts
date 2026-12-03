/**
 * Admins setting teams by hand (instead of, or after, the automatic matching).
 * Pure: the caller supplies who is here and who is on court now.
 */
import { FULL_TEAM_SIZE } from "./constants";
import type { Result } from "./types";

export type TeamEditError = "duplicate_player" | "not_here" | "empty_team" | "team_too_big";

export type Teams = { teamA: string[]; teamB: string[] };

/**
 * Admin-chosen teams are valid when every player is here (checked in, on the
 * line), nobody is on both teams or listed twice, and each side has 1 to 5
 * players. Teams may be uneven: final sorting happens on the court.
 */
export function validateTeams({
  teamA,
  teamB,
  here,
  maxPerTeam = FULL_TEAM_SIZE,
}: Teams & { here: ReadonlySet<string>; maxPerTeam?: number }): Result<Teams, TeamEditError> {
  if (teamA.length === 0 || teamB.length === 0) return { ok: false, error: "empty_team" };
  if (teamA.length > maxPerTeam || teamB.length > maxPerTeam) return { ok: false, error: "team_too_big" };
  const all = [...teamA, ...teamB];
  if (new Set(all).size !== all.length) return { ok: false, error: "duplicate_player" };
  if (all.some((id) => !here.has(id))) return { ok: false, error: "not_here" };
  return { ok: true, value: { teamA: [...teamA], teamB: [...teamB] } };
}

/**
 * What changes on court when an admin replaces the teams: who newly goes on
 * court, and who comes off (they go to the front of the line, since they were
 * due to play).
 */
export function teamChanges(onCourtBefore: readonly string[], teams: Teams): { joined: string[]; benched: string[] } {
  const before = new Set(onCourtBefore);
  const after = new Set([...teams.teamA, ...teams.teamB]);
  return {
    joined: [...after].filter((id) => !before.has(id)),
    benched: onCourtBefore.filter((id) => !after.has(id)),
  };
}
