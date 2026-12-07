import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gameDays, gamePlayers, games, lineEntries, locations, players } from "@/lib/db/schema";
import { normalizeGameDayCode } from "@/lib/services/game-day";
import { getPlayerSummary } from "@/lib/services/players";
import { buildGameDayState, type GameDayState, type GamePlayerRow, type GameRow, type RosterRow } from "./public-state";

/** Load the public state for a game day, plus where the viewer stands. Null if no such game day. */
export async function loadGameDayState(code: string, viewerPlayerId: string | null): Promise<GameDayState | null> {
  const [found] = await db()
    .select({
      gameDay: {
        id: gameDays.id,
        code: gameDays.code,
        startsAt: gameDays.startsAt,
        rsvpClosesAt: gameDays.rsvpClosesAt,
        status: gameDays.status,
        version: gameDays.version,
        allowFourOnFour: gameDays.allowFourOnFour,
        teamSize: gameDays.teamSize,
        isPublic: gameDays.isPublic,
      },
      location: { name: locations.name, address: locations.address },
    })
    .from(gameDays)
    .innerJoin(locations, eq(locations.id, gameDays.locationId))
    .where(eq(gameDays.code, normalizeGameDayCode(code)))
    .limit(1);
  if (!found) return null;

  // Explicit columns only: never select phone, email, age, or birth date here.
  const rows: RosterRow[] = await db()
    .select({
      entryId: lineEntries.id,
      hostEntryId: lineEntries.hostEntryId,
      response: lineEntries.response,
      lineKey: lineEntries.lineKey,
      playerId: lineEntries.playerId,
      playerFirstName: players.firstName,
      playerLastName: players.lastName,
      entryFirstName: lineEntries.firstName,
      entryLastName: lineEntries.lastName,
      heightIn: players.heightIn,
      weightLb: players.weightLb,
      courtState: lineEntries.courtState,
      queueKey: lineEntries.queueKey,
      queueTiebreak: lineEntries.queueTiebreak,
      attendance: lineEntries.attendance,
      arrivedAt: lineEntries.arrivedAt,
      source: lineEntries.source,
    })
    .from(lineEntries)
    .leftJoin(players, eq(players.id, lineEntries.playerId))
    .where(eq(lineEntries.gameDayId, found.gameDay.id));

  const dayGames: GameRow[] = await db()
    .select({
      id: games.id,
      number: games.number,
      status: games.status,
      winner: games.winner,
      teamSize: games.teamSize,
      teamsSetByAdmin: games.teamsSetByAdmin,
      scoreA: games.scoreA,
      scoreB: games.scoreB,
    })
    .from(games)
    .where(eq(games.gameDayId, found.gameDay.id));
  const dayGamePlayers: GamePlayerRow[] = dayGames.length
    ? await db()
        .select({ gameId: gamePlayers.gameId, entryId: gamePlayers.lineEntryId, team: gamePlayers.team })
        .from(gamePlayers)
        .where(inArray(gamePlayers.gameId, dayGames.map((game) => game.id)))
    : [];

  const viewer = viewerPlayerId ? await getPlayerSummary(viewerPlayerId) : null;

  return buildGameDayState({
    gameDay: found.gameDay,
    location: found.location,
    rows,
    games: dayGames,
    gamePlayers: dayGamePlayers,
    viewer,
    now: new Date(),
  });
}
