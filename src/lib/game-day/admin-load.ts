import "server-only";
import { and, asc, eq, gte, inArray, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gameDays, lineEntries, locations, players } from "@/lib/db/schema";
import { splitLine } from "@/lib/line/order";
import { normalizeGameDayCode } from "@/lib/services/game-day";
import { getSettings } from "@/lib/services/settings";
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
};

export type AdminGameDaySummary = {
  code: string;
  startsAt: string;
  locationName: string;
  count: number;
  rosterSize: number;
  isConfirmed: boolean;
  waiting: number;
};

/** Game days that haven't finished yet (anything starting less than 6 hours ago or later). */
export async function listUpcomingGameDays(now: Date): Promise<AdminGameDaySummary[]> {
  const since = new Date(now.getTime() - 6 * 60 * 60_000);
  const days = await db()
    .select({ id: gameDays.id, code: gameDays.code, startsAt: gameDays.startsAt, locationName: locations.name })
    .from(gameDays)
    .innerJoin(locations, eq(locations.id, gameDays.locationId))
    .where(and(gte(gameDays.startsAt, since), ne(gameDays.status, "canceled")))
    .orderBy(asc(gameDays.startsAt))
    .limit(120);
  if (days.length === 0) return [];

  const { rosterSize } = await getSettings();
  const rows = await db()
    .select(rosterColumns)
    .from(lineEntries)
    .leftJoin(players, eq(players.id, lineEntries.playerId))
    .where(inArray(lineEntries.gameDayId, days.map((day) => day.id)));

  return days.map((day) => {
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
      isConfirmed: split.isConfirmed,
      waiting: split.waiting.length,
    };
  });
}

export type AdminGameDay = {
  code: string;
  startsAt: string;
  rsvpClosesAt: string;
  location: { name: string; address: string };
  line: AdminLine;
  /** Teams, Up Next and today's results: the same view players see. */
  court: PublicCourt;
};

export async function loadAdminGameDay(code: string): Promise<AdminGameDay | null> {
  const [day] = await db()
    .select({
      id: gameDays.id,
      code: gameDays.code,
      startsAt: gameDays.startsAt,
      rsvpClosesAt: gameDays.rsvpClosesAt,
      locationName: locations.name,
      locationAddress: locations.address,
    })
    .from(gameDays)
    .innerJoin(locations, eq(locations.id, gameDays.locationId))
    .where(eq(gameDays.code, normalizeGameDayCode(code)))
    .limit(1);
  if (!day) return null;

  const { rosterSize } = await getSettings();
  const rows: RosterRow[] = await db()
    .select(rosterColumns)
    .from(lineEntries)
    .leftJoin(players, eq(players.id, lineEntries.playerId))
    .where(eq(lineEntries.gameDayId, day.id));

  const publicState = await loadGameDayState(day.code, null);
  if (!publicState) return null;

  return {
    code: day.code,
    startsAt: day.startsAt.toISOString(),
    rsvpClosesAt: day.rsvpClosesAt.toISOString(),
    location: { name: day.locationName, address: day.locationAddress },
    line: buildAdminLine(rows, rosterSize),
    court: publicState.gameDay.court,
  };
}
