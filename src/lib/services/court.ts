import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { gameDays, gamePlayers, games, lineEntries, players } from "@/lib/db/schema";
import { FULL_TEAM_SIZE } from "@/lib/line/constants";
import { courtQueue, planNextGame, tentativeTeams } from "@/lib/line/court";
import { splitLine } from "@/lib/line/order";
import type { Result, Rng } from "@/lib/line/types";
import { loadLine, rosterSize, withLockedGameDay } from "./game-day";

export type RecordWinnerError = "game_day_not_found" | "not_confirmed" | "stale" | "game_day_closed";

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
    const split = splitLine(line.entries, await rosterSize(tx));
    const onLine = new Set(split.ranked.map((entry) => entry.id));
    const dayGames = await tx.select().from(games).where(eq(games.gameDayId, gameDay.id)).orderBy(asc(games.number));
    const current = dayGames.find((game) => game.status === "playing");

    let winners: string[];
    let losers: string[];
    let queue: string[];
    let finishedNumber: number;
    let teamSize = FULL_TEAM_SIZE;

    if (!current) {
      // First result of the day: save game 1 as the tentative teams everyone saw.
      if (dayGames.length > 0) return { ok: false, error: "stale" };
      if (!split.isConfirmed) return { ok: false, error: "not_confirmed" };
      if (input.gameNumber !== 1) return { ok: false, error: "stale" };

      const heights = await heightsFor(tx, split.inLine.map((entry) => entry.id));
      const teams = tentativeTeams(
        gameDay.id,
        split.inLine.map((entry) => ({ id: entry.id, heightIn: heights.get(entry.id) ?? null })),
      );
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
      queue = split.waiting.map((entry) => entry.id); // RSVP order until check-in exists
      finishedNumber = 1;
    } else {
      if (current.number !== input.gameNumber) return { ok: false, error: "stale" };
      teamSize = current.teamSize;
      const roster = await tx.select().from(gamePlayers).where(eq(gamePlayers.gameId, current.id));
      // Anyone who dropped out mid-session no longer counts on either side.
      winners = roster.filter((p) => p.team === input.winner && onLine.has(p.lineEntryId)).map((p) => p.lineEntryId);
      losers = roster.filter((p) => p.team !== input.winner && onLine.has(p.lineEntryId)).map((p) => p.lineEntryId);
      await tx
        .update(games)
        .set({ status: "done", winner: input.winner, finishedAt: input.now })
        .where(eq(games.id, current.id));
      queue = courtQueue(
        line.rows.map((row) => ({
          id: row.id,
          onLine: onLine.has(row.id),
          courtState: row.courtState,
          queueKey: row.queueKey,
          queueTiebreak: row.queueTiebreak,
          lineKey: row.lineKey,
        })),
      );
      finishedNumber = current.number;
    }

    const plan = planNextGame({ winners, losers, queue, teamSize, rng: input.rng });

    const [next] = await tx
      .insert(games)
      .values({ gameDayId: gameDay.id, number: finishedNumber + 1, teamSize, status: "playing", startedAt: input.now })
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
