import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { gameDays, gamePlayers, games, lineEntries, players, type UndoSnapshot } from "@/lib/db/schema";

import { arrivalOrder, gameOneFromArrivals } from "@/lib/line/arrival";
import { courtQueue, planNextGame, tentativeTeams } from "@/lib/line/court";
import { validateScore, type ScoreError } from "@/lib/line/score";
import type { FirstTeams } from "@/lib/line/teams";
import { nextTeamSize } from "@/lib/line/game-size";
import { teamChanges, validateTeams, type TeamEditError } from "@/lib/line/team-edit";
import { splitLine } from "@/lib/line/order";
import type { Result, Rng } from "@/lib/line/types";
import { loadLine, sizeRules, withLockedGameDay } from "./game-day";

export type RecordWinnerError = "game_day_not_found" | "not_enough_here" | "stale" | "game_day_closed";

export type RecordWinnerResult = { finishedGame: number; nextGame: number };

type Side = "A" | "B";
const other = (side: Side): Side => (side === "A" ? "B" : "A");

/**
 * An admin taps who won game `gameNumber`. Winners stay on (keeping their team
 * letter), the next 5 from the line play them, losers not pulled back go to the
 * end of the line in random order. The first tap also saves game 1 exactly as
 * the tentative teams everyone was shown.
 *
 * `gameNumber` guards against two admins (or a double tap) recording the same game twice.
 */
export async function recordWinner(input: {
  code: string;
  gameNumber: number;
  winner: Side;
  now: Date;
  rng: Rng;
}): Promise<Result<RecordWinnerResult, RecordWinnerError>> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<Result<RecordWinnerResult, RecordWinnerError>> => {
    if (gameDay.status === "canceled" || gameDay.status === "finished") return { ok: false, error: "game_day_closed" };

    const line = await loadLine(tx, gameDay.id);
    const rules = sizeRules(gameDay);
    const split = splitLine(line.entries, rules.rosterSize);
    const onLine = new Set(split.ranked.map((entry) => entry.id));
    // Only people who are here play: on the line, checked in / marked present.
    const here = new Set(line.rows.filter((row) => onLine.has(row.id) && row.attendance === "present").map((row) => row.id));
    const dayGames = await tx.select().from(games).where(eq(games.gameDayId, gameDay.id)).orderBy(asc(games.number));
    const current = dayGames.find((game) => game.status === "playing");

    let winners: string[];
    let losers: string[];
    let queue: string[];
    let finishedNumber: number;
    // 5 on 5 with 10+ here; 4 on 4 with 8 or 9 if an admin allowed it.
    const sizeFromHere = nextTeamSize(here.size, gameDay.allowFourOnFour, rules);
    let teamSize: number;

    if (!current) {
      // First result of the day: save game 1 as the teams everyone saw: the first 10 to arrive.
      if (dayGames.length > 0) return { ok: false, error: "stale" };
      if (input.gameNumber !== 1) return { ok: false, error: "stale" };
      const gameOne = await gameOneTeams(tx, gameDay, line.rows, onLine, here, sizeFromHere);
      if (!gameOne) return { ok: false, error: "not_enough_here" };
      teamSize = gameOne.teamSize;
      const { teams } = gameOne;
      const [game1] = await tx
        .insert(games)
        .values({
          gameDayId: gameDay.id,
          number: 1,
          teamSize,
          status: "done",
          winner: input.winner,
          startedAt: input.now,
          finishedAt: input.now,
        })
        .returning({ id: games.id });
      await tx.insert(gamePlayers).values([
        ...teams.teamA.map((lineEntryId) => ({ gameId: game1.id, lineEntryId, team: "A" as const })),
        ...teams.teamB.map((lineEntryId) => ({ gameId: game1.id, lineEntryId, team: "B" as const })),
      ]);
      await tx
        .update(gameDays)
        .set({ status: "in_play", teamMode: teams.mode })
        .where(eq(gameDays.id, gameDay.id));

      winners = input.winner === "A" ? teams.teamA : teams.teamB;
      losers = input.winner === "A" ? teams.teamB : teams.teamA;
      queue = gameOne.waiting; // everyone else here, in arrival order
      finishedNumber = 1;
    } else {
      if (current.number !== input.gameNumber) return { ok: false, error: "stale" };
      // If people left and there's no longer enough for any size, keep the current size (losers fill in).
      teamSize = sizeFromHere ?? current.teamSize;
      const roster = await tx.select().from(gamePlayers).where(eq(gamePlayers.gameId, current.id));
      // Anyone who dropped out or was marked a no-show mid-session no longer counts on either side.
      winners = roster.filter((p) => p.team === input.winner && here.has(p.lineEntryId)).map((p) => p.lineEntryId);
      losers = roster.filter((p) => p.team !== input.winner && here.has(p.lineEntryId)).map((p) => p.lineEntryId);
      await tx
        .update(games)
        .set({ status: "done", winner: input.winner, finishedAt: input.now })
        .where(eq(games.id, current.id));
      queue = courtQueue(
        line.rows.map((row) => ({
          id: row.id,
          onLine: onLine.has(row.id),
          present: here.has(row.id),
          courtState: row.courtState,
          queueKey: row.queueKey,
          queueTiebreak: row.queueTiebreak,
          lineKey: row.lineKey,
        })),
      );
      finishedNumber = current.number;
    }

    const plan = planNextGame({ winners, losers, queue, teamSize, rng: input.rng });

    // Remember where everyone we're about to move in the line was, so Undo can restore it exactly.
    const rowsById = new Map(line.rows.map((row) => [row.id, row]));
    const undoSnapshot: UndoSnapshot = {
      queue: [...plan.losersToBack, ...plan.winnersBenched].map((entryId) => {
        const row = rowsById.get(entryId);
        return { entryId, queueKey: row?.queueKey?.toISOString() ?? null, queueTiebreak: row?.queueTiebreak ?? 0 };
      }),
    };

    const [next] = await tx
      .insert(games)
      .values({
        gameDayId: gameDay.id,
        number: finishedNumber + 1,
        teamSize,
        status: "playing",
        startedAt: input.now,
        undoSnapshot,
      })
      .returning({ id: games.id });
    await tx.insert(gamePlayers).values([
      ...plan.stayOn.map((lineEntryId) => ({ gameId: next.id, lineEntryId, team: input.winner })),
      ...plan.challengers.map((lineEntryId) => ({ gameId: next.id, lineEntryId, team: other(input.winner) })),
    ]);

    // Everyone on the line is waiting except the two teams now on court.
    const onCourt = [...plan.stayOn, ...plan.challengers];
    await tx
      .update(lineEntries)
      .set({ courtState: "waiting" })
      .where(and(eq(lineEntries.gameDayId, gameDay.id), eq(lineEntries.courtState, "on_court")));
    if (onCourt.length > 0) {
      await tx.update(lineEntries).set({ courtState: "on_court" }).where(inArray(lineEntries.id, onCourt));
    }
    // A winner benched because games shrank (5 → 4 a side) goes to the very front of the line.
    for (const [index, entryId] of plan.winnersBenched.entries()) {
      await tx
        .update(lineEntries)
        .set({ queueKey: new Date(index), queueTiebreak: index })
        .where(eq(lineEntries.id, entryId));
    }
    // Losers not pulled back in go to the end of the line, in the random order rotate() chose.
    for (const [index, entryId] of plan.losersToBack.entries()) {
      await tx
        .update(lineEntries)
        .set({ queueKey: input.now, queueTiebreak: index })
        .where(eq(lineEntries.id, entryId));
    }

    await tx
      .update(gameDays)
      .set({ version: sql`${gameDays.version} + 1` })
      .where(eq(gameDays.id, gameDay.id));
    return { ok: true, value: { finishedGame: finishedNumber, nextGame: finishedNumber + 1 } };
  });
  return result ?? { ok: false, error: "game_day_not_found" };
}

/** Admin turns "Run 4 on 4" on or off for a game day. Takes effect from the next game. */
export async function setFourOnFour(input: { code: string; enabled: boolean }): Promise<Result<null, "game_day_not_found">> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay) => {
    await tx
      .update(gameDays)
      .set({ allowFourOnFour: input.enabled, version: sql`${gameDays.version} + 1` })
      .where(eq(gameDays.id, gameDay.id));
    return { ok: true as const, value: null };
  });
  return result ?? { ok: false, error: "game_day_not_found" };
}

export type UndoError = "game_day_not_found" | "nothing_to_undo" | "stale";

/**
 * Undo the most recent Who Won? tap: the game it finished goes back on court
 * (or, for game 1, back to the tentative teams), the game it started is
 * deleted, and the losers it sent to the back return to their old spots.
 * `finishedGame` must be the game whose result is being undone (double-tap guard).
 */
export async function undoLastResult(input: {
  code: string;
  finishedGame: number;
}): Promise<Result<{ undoneGame: number }, UndoError>> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<Result<{ undoneGame: number }, UndoError>> => {
    const dayGames = await tx.select().from(games).where(eq(games.gameDayId, gameDay.id)).orderBy(asc(games.number));
    const current = dayGames.find((game) => game.status === "playing");
    const finished = current ? dayGames.find((game) => game.number === current.number - 1) : undefined;
    if (!current || !finished) return { ok: false, error: "nothing_to_undo" };
    if (finished.number !== input.finishedGame) return { ok: false, error: "stale" };

    for (const entry of current.undoSnapshot?.queue ?? []) {
      await tx
        .update(lineEntries)
        .set({ queueKey: entry.queueKey ? new Date(entry.queueKey) : null, queueTiebreak: entry.queueTiebreak })
        .where(and(eq(lineEntries.id, entry.entryId), eq(lineEntries.gameDayId, gameDay.id)));
    }

    await tx.delete(games).where(eq(games.id, current.id)); // its game_players go with it
    await tx
      .update(lineEntries)
      .set({ courtState: "waiting" })
      .where(and(eq(lineEntries.gameDayId, gameDay.id), eq(lineEntries.courtState, "on_court")));

    const gameOneSavedByTap = finished.number === 1 && !finished.teamsSetByAdmin && finished.scoreA === null && finished.scoreB === null;
    if (gameOneSavedByTap) {
      // Game 1 was saved by the first tap; undoing it returns to the tentative teams.
      // (A game 1 that was on court before the tap, because an admin set its teams
      // or someone kept score, goes back on court instead, below, score and all.)
      await tx.delete(games).where(eq(games.id, finished.id));
      await tx.update(gameDays).set({ status: "scheduled", teamMode: null }).where(eq(gameDays.id, gameDay.id));
    } else {
      await tx.update(games).set({ status: "playing", winner: null, finishedAt: null }).where(eq(games.id, finished.id));
      const roster = await tx.select({ id: gamePlayers.lineEntryId }).from(gamePlayers).where(eq(gamePlayers.gameId, finished.id));
      if (roster.length > 0) {
        await tx
          .update(lineEntries)
          .set({ courtState: "on_court" })
          .where(inArray(lineEntries.id, roster.map((row) => row.id)));
      }
    }

    await tx
      .update(gameDays)
      .set({ version: sql`${gameDays.version} + 1` })
      .where(eq(gameDays.id, gameDay.id));
    return { ok: true, value: { undoneGame: finished.number } };
  });
  return result ?? { ok: false, error: "game_day_not_found" };
}

export type SetTeamsError = TeamEditError | "game_day_not_found" | "game_day_closed" | "stale";

/**
 * An admin sets the teams by hand, for game 1 before it's played or for the
 * game on court. Every player must be here. Game 1 is then saved on court with
 * these teams (no longer rebuilt from the automatic matching). Anyone taken off
 * the court goes to the front of the line; anyone put on comes off the line.
 * `gameNumber` is the game being edited (1 for the tentative game 1), as a
 * stale-screen guard.
 */
export async function setTeams(input: {
  code: string;
  gameNumber: number;
  teamA: string[];
  teamB: string[];
  now: Date;
}): Promise<Result<{ gameNumber: number }, SetTeamsError>> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<Result<{ gameNumber: number }, SetTeamsError>> => {
    if (gameDay.status === "canceled" || gameDay.status === "finished") return { ok: false, error: "game_day_closed" };

    const line = await loadLine(tx, gameDay.id);
    const rules = sizeRules(gameDay);
    const onLine = new Set(splitLine(line.entries, rules.rosterSize).ranked.map((entry) => entry.id));
    const here = new Set(line.rows.filter((row) => onLine.has(row.id) && row.attendance === "present").map((row) => row.id));
    const valid = validateTeams({ teamA: input.teamA, teamB: input.teamB, here, maxPerTeam: rules.rosterSize / 2 });
    if (!valid.ok) return valid;
    const teams = valid.value;
    const teamSize = Math.max(teams.teamA.length, teams.teamB.length);

    const dayGames = await tx.select().from(games).where(eq(games.gameDayId, gameDay.id)).orderBy(asc(games.number));
    const current = dayGames.find((game) => game.status === "playing");

    let gameId: string;
    let onCourtBefore: string[];
    if (current) {
      if (current.number !== input.gameNumber) return { ok: false, error: "stale" };
      gameId = current.id;
      onCourtBefore = (await tx.select().from(gamePlayers).where(eq(gamePlayers.gameId, current.id))).map((p) => p.lineEntryId);
      await tx.delete(gamePlayers).where(eq(gamePlayers.gameId, current.id));
      await tx.update(games).set({ teamSize, teamsSetByAdmin: true }).where(eq(games.id, current.id));
    } else {
      // Game 1 hasn't been played: save it on court now, with the admin's teams.
      if (dayGames.length > 0 || input.gameNumber !== 1) return { ok: false, error: "stale" };
      const [game1] = await tx
        .insert(games)
        .values({ gameDayId: gameDay.id, number: 1, teamSize, status: "playing", startedAt: input.now, teamsSetByAdmin: true })
        .returning({ id: games.id });
      gameId = game1.id;
      onCourtBefore = [];
      await tx.update(gameDays).set({ status: "in_play" }).where(eq(gameDays.id, gameDay.id));
    }

    await tx.insert(gamePlayers).values([
      ...teams.teamA.map((lineEntryId) => ({ gameId, lineEntryId, team: "A" as const })),
      ...teams.teamB.map((lineEntryId) => ({ gameId, lineEntryId, team: "B" as const })),
    ]);

    const { joined, benched } = teamChanges(onCourtBefore, teams);
    if (joined.length > 0) {
      await tx.update(lineEntries).set({ courtState: "on_court" }).where(inArray(lineEntries.id, joined));
    }
    // Taken off the court: back to the very front of the line, in the order they were listed.
    for (const [index, entryId] of benched.entries()) {
      await tx
        .update(lineEntries)
        .set({ courtState: "waiting", queueKey: new Date(index), queueTiebreak: index })
        .where(eq(lineEntries.id, entryId));
    }

    await tx
      .update(gameDays)
      .set({ version: sql`${gameDays.version} + 1` })
      .where(eq(gameDays.id, gameDay.id));
    return { ok: true, value: { gameNumber: current?.number ?? 1 } };
  });
  return result ?? { ok: false, error: "game_day_not_found" };
}

/**
 * Game 1's teams from the first arrivals: the same seeded draw every phone
 * shows as the tentative teams. Null if not enough are here to play.
 */
async function gameOneTeams(
  tx: Tx,
  gameDay: { id: string },
  rows: readonly { id: string; arrivedAt: Date | null }[],
  onLine: ReadonlySet<string>,
  here: ReadonlySet<string>,
  teamSize: number | null,
): Promise<{ teamSize: number; teams: FirstTeams; waiting: string[] } | null> {
  if (teamSize === null) return null;
  const gameOne = gameOneFromArrivals(
    arrivalOrder(rows.map((row) => ({ id: row.id, onLine: onLine.has(row.id), present: here.has(row.id), arrivedAt: row.arrivedAt }))),
    teamSize * 2,
  );
  if (!gameOne) return null;
  const heights = await heightsFor(tx, gameOne.players);
  const teams = tentativeTeams(
    gameDay.id,
    gameOne.players.map((id) => ({ id, heightIn: heights.get(id) ?? null })),
  );
  return { teamSize, teams, waiting: gameOne.waiting };
}

export type SetScoreError = ScoreError | "game_day_not_found" | "game_day_closed" | "stale" | "not_enough_here";

/**
 * The admin (or the game day's creator) keeps score for the game on court.
 * Every phone shows it. Scoring game 1 before the first Who Won? tap saves
 * game 1 on court with the tentative teams everyone was shown (so the score
 * has a game to belong to). `gameNumber` guards against a stale screen.
 */
export async function setScore(input: {
  code: string;
  gameNumber: number;
  scoreA: number;
  scoreB: number;
  now: Date;
}): Promise<Result<{ gameNumber: number }, SetScoreError>> {
  const valid = validateScore({ scoreA: input.scoreA, scoreB: input.scoreB });
  if (!valid.ok) return valid;
  const { scoreA, scoreB } = valid.value;

  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<Result<{ gameNumber: number }, SetScoreError>> => {
    if (gameDay.status === "canceled" || gameDay.status === "finished") return { ok: false, error: "game_day_closed" };
    const dayGames = await tx.select().from(games).where(eq(games.gameDayId, gameDay.id)).orderBy(asc(games.number));
    const current = dayGames.find((game) => game.status === "playing");

    if (current) {
      if (current.number !== input.gameNumber) return { ok: false, error: "stale" };
      await tx.update(games).set({ scoreA, scoreB }).where(eq(games.id, current.id));
    } else {
      if (dayGames.length > 0 || input.gameNumber !== 1) return { ok: false, error: "stale" };
      const line = await loadLine(tx, gameDay.id);
      const rules = sizeRules(gameDay);
      const onLine = new Set(splitLine(line.entries, rules.rosterSize).ranked.map((entry) => entry.id));
      const here = new Set(line.rows.filter((row) => onLine.has(row.id) && row.attendance === "present").map((row) => row.id));
      const gameOne = await gameOneTeams(tx, gameDay, line.rows, onLine, here, nextTeamSize(here.size, gameDay.allowFourOnFour, rules));
      if (!gameOne) return { ok: false, error: "not_enough_here" };

      const [game1] = await tx
        .insert(games)
        .values({ gameDayId: gameDay.id, number: 1, teamSize: gameOne.teamSize, status: "playing", startedAt: input.now, scoreA, scoreB })
        .returning({ id: games.id });
      await tx.insert(gamePlayers).values([
        ...gameOne.teams.teamA.map((lineEntryId) => ({ gameId: game1.id, lineEntryId, team: "A" as const })),
        ...gameOne.teams.teamB.map((lineEntryId) => ({ gameId: game1.id, lineEntryId, team: "B" as const })),
      ]);
      await tx
        .update(lineEntries)
        .set({ courtState: "on_court" })
        .where(inArray(lineEntries.id, [...gameOne.teams.teamA, ...gameOne.teams.teamB]));
      await tx.update(gameDays).set({ status: "in_play", teamMode: gameOne.teams.mode }).where(eq(gameDays.id, gameDay.id));
    }

    await tx
      .update(gameDays)
      .set({ version: sql`${gameDays.version} + 1` })
      .where(eq(gameDays.id, gameDay.id));
    return { ok: true, value: { gameNumber: current?.number ?? 1 } };
  });
  return result ?? { ok: false, error: "game_day_not_found" };
}

/** Heights for line entries (guests have none). */
async function heightsFor(tx: Tx, entryIds: string[]): Promise<Map<string, number | null>> {
  if (entryIds.length === 0) return new Map();
  const rows = await tx
    .select({ id: lineEntries.id, heightIn: players.heightIn })
    .from(lineEntries)
    .leftJoin(players, eq(players.id, lineEntries.playerId))
    .where(inArray(lineEntries.id, entryIds));
  return new Map(rows.map((row) => [row.id, row.heightIn]));
}
