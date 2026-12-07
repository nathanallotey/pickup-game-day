import "server-only";
import { and, asc, eq, gte, inArray, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gameDays, lineEntries, locations, players } from "@/lib/db/schema";
import { splitLine } from "@/lib/line/order";
import { normalizeGameDayCode } from "@/lib/services/game-day";
import { sizeRulesFor } from "@/lib/line/game-size";
import { buildAdminLine, type AdminLine } from "./admin-view";
import { loadGameDayState } from "./load-state";
import type { PublicCourt, RosterRow } from "./public-state";

/** Same narrow select as the public page: never phone, email, or age. */
const rosterColumns = {
  entryId: lineEntries.id,
  gameDayId: lineEntries.gameDayId,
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
};

export type AdminGameDaySummary = {
  code: string;
  startsAt: string;
  locationName: string;
  count: number;
  rosterSize: number;
  /** Game type: 3, 4 or 5 a side. */
  teamSize: number;
  isPublic: boolean;
  isConfirmed: boolean;
  waiting: number;
};

/** Game days that haven't finished yet (anything starting less than 6 hours ago or later). */
export async function listUpcomingGameDays(now: Date): Promise<AdminGameDaySummary[]> {
  const since = new Date(now.getTime() - 6 * 60 * 60_000);
  const days = await db()
    .select({ id: gameDays.id, code: gameDays.code, startsAt: gameDays.startsAt, teamSize: gameDays.teamSize, isPublic: gameDays.isPublic, locationName: locations.name })
    .from(gameDays)
    .innerJoin(locations, eq(locations.id, gameDays.locationId))
    .where(and(gte(gameDays.startsAt, since), ne(gameDays.status, "canceled")))
    .orderBy(asc(gameDays.startsAt))
    .limit(120);
  if (days.length === 0) return [];

  const rows = await db()
    .select(rosterColumns)
    .from(lineEntries)
    .leftJoin(players, eq(players.id, lineEntries.playerId))
    .where(inArray(lineEntries.gameDayId, days.map((day) => day.id)));

  return days.map((day) => {
    const { rosterSize } = sizeRulesFor(day.teamSize);
    const split = splitLine(
      rows
        .filter((r) => r.gameDayId === day.id)
        .map((r) => ({ id: r.entryId, hostEntryId: r.hostEntryId, response: r.response, lineKey: r.lineKey })),
      rosterSize,
    );
    return {
      code: day.code,
      startsAt: day.startsAt.toISOString(),
      locationName: day.locationName,
      count: split.count,
      rosterSize,
      teamSize: day.teamSize,
      isPublic: day.isPublic,
      isConfirmed: split.isConfirmed,
      waiting: split.waiting.length,
    };
  });
}

/** Upcoming game days a player created, so they can get back to running the court. */
export async function listGameDaysCreatedBy(playerId: string, now: Date): Promise<{ code: string; startsAt: string; locationName: string; teamSize: number }[]> {
  const since = new Date(now.getTime() - 6 * 60 * 60_000);
  const days = await db()
    .select({ code: gameDays.code, startsAt: gameDays.startsAt, locationName: locations.name, teamSize: gameDays.teamSize })
    .from(gameDays)
    .innerJoin(locations, eq(locations.id, gameDays.locationId))
    .where(and(eq(gameDays.createdByPlayerId, playerId), gte(gameDays.startsAt, since), ne(gameDays.status, "canceled")))
    .orderBy(asc(gameDays.startsAt))
    .limit(20);
  return days.map((day) => ({ ...day, startsAt: day.startsAt.toISOString() }));
}

export type AdminGameDay = {
  code: string;
  startsAt: string;
  rsvpClosesAt: string;
  /** Game type: 3, 4 or 5 a side. */
  teamSize: number;
  isPublic: boolean;
  location: { name: string; address: string };
  line: AdminLine;
  /** Teams, Up Next and today's results: the same view players see. */
  court: PublicCourt;
  /** Registered players not on the line, for adding a walk-in. Names only. */
  walkInCandidates: { playerId: string; name: string }[];
};

export async function loadAdminGameDay(code: string): Promise<AdminGameDay | null> {
  const [day] = await db()
    .select({
      id: gameDays.id,
      code: gameDays.code,
      startsAt: gameDays.startsAt,
      rsvpClosesAt: gameDays.rsvpClosesAt,
      teamSize: gameDays.teamSize,
      isPublic: gameDays.isPublic,
      locationName: locations.name,
      locationAddress: locations.address,
    })
    .from(gameDays)
    .innerJoin(locations, eq(locations.id, gameDays.locationId))
    .where(eq(gameDays.code, normalizeGameDayCode(code)))
    .limit(1);
  if (!day) return null;

  const { rosterSize } = sizeRulesFor(day.teamSize);
  const rows: RosterRow[] = await db()
    .select(rosterColumns)
    .from(lineEntries)
    .leftJoin(players, eq(players.id, lineEntries.playerId))
    .where(eq(lineEntries.gameDayId, day.id));

  const publicState = await loadGameDayState(day.code, null);
  if (!publicState) return null;

  const onLineNow = new Set(
    rows.filter((row) => row.response === "yes" && row.playerId).map((row) => row.playerId as string),
  );
  const everyone = await db()
    .select({ playerId: players.id, firstName: players.firstName, lastName: players.lastName })
    .from(players)
    .orderBy(asc(players.firstName), asc(players.lastName));
  const walkInCandidates = everyone
    .filter((player) => !onLineNow.has(player.playerId))
    .map((player) => ({ playerId: player.playerId, name: `${player.firstName} ${player.lastName}` }));

  return {
    code: day.code,
    startsAt: day.startsAt.toISOString(),
    rsvpClosesAt: day.rsvpClosesAt.toISOString(),
    teamSize: day.teamSize,
    isPublic: day.isPublic,
    location: { name: day.locationName, address: day.locationAddress },
    line: buildAdminLine(rows, rosterSize),
    court: publicState.gameDay.court,
    walkInCandidates,
  };
}
