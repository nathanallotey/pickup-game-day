import "server-only";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gameDays, lineEntries, locations } from "@/lib/db/schema";
import { sizeRulesFor } from "@/lib/line/game-size";
import { splitLine } from "@/lib/line/order";

/** A public game day still taking RSVPs, for /active-gamedays. No player data at all. */
export type ActiveGameDay = {
  code: string;
  startsAt: string;
  rsvpClosesAt: string;
  teamSize: number;
  location: { name: string; address: string };
  count: number;
  rosterSize: number;
  isConfirmed: boolean;
  waiting: number;
};

/** Public game days whose RSVPs are still open (not canceled or finished), soonest first. */
export async function listActiveGameDays(now: Date): Promise<ActiveGameDay[]> {
  const days = await db()
    .select({
      id: gameDays.id,
      code: gameDays.code,
      startsAt: gameDays.startsAt,
      rsvpClosesAt: gameDays.rsvpClosesAt,
      teamSize: gameDays.teamSize,
      locationName: locations.name,
      locationAddress: locations.address,
    })
    .from(gameDays)
    .innerJoin(locations, eq(locations.id, gameDays.locationId))
    .where(
      and(
        eq(gameDays.isPublic, true),
        gt(gameDays.rsvpClosesAt, now),
        inArray(gameDays.status, ["scheduled", "in_play"]),
      ),
    )
    .orderBy(asc(gameDays.startsAt))
    .limit(100);
  if (days.length === 0) return [];

  // Only what's needed to count the line: no names, no player ids.
  const entries = await db()
    .select({
      id: lineEntries.id,
      gameDayId: lineEntries.gameDayId,
      hostEntryId: lineEntries.hostEntryId,
      response: lineEntries.response,
      lineKey: lineEntries.lineKey,
    })
    .from(lineEntries)
    .where(inArray(lineEntries.gameDayId, days.map((day) => day.id)));

  return days.map((day) => {
    const { rosterSize } = sizeRulesFor(day.teamSize);
    const split = splitLine(
      entries.filter((entry) => entry.gameDayId === day.id),
      rosterSize,
    );
    return {
      code: day.code,
      startsAt: day.startsAt.toISOString(),
      rsvpClosesAt: day.rsvpClosesAt.toISOString(),
      teamSize: day.teamSize,
      location: { name: day.locationName, address: day.locationAddress },
      count: split.count,
      rosterSize,
      isConfirmed: split.isConfirmed,
      waiting: split.waiting.length,
    };
  });
}
