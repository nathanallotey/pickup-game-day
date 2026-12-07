import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { Creator } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { gameDays, gameSeries, locations } from "@/lib/db/schema";
import type { GameTeamSize } from "@/lib/line/constants";
import { rsvpClosesAt } from "@/lib/line/cutoff";
import type { Result } from "@/lib/line/types";
import { gameDayCode, planDates, startsAtFor } from "@/lib/schedule/plan";

export type LocationChoice = { locationId: string } | { newLocation: { name: string; address: string; code: string } };

export type CreateGameDaysInput = {
  startDate: string;
  startTime: string;
  recurring: { weekdays: number[]; weeks: number } | null;
  location: LocationChoice;
  /** Game type: 3, 4 or 5 a side. */
  teamSize: GameTeamSize;
  /** Public game days are listed on /active-gamedays; private ones are link-only. */
  isPublic: boolean;
  creator: Creator;
  now: Date;
};

export type CreateGameDaysError = "no_dates" | "in_the_past" | "location_not_found" | "location_code_taken";

export type CreatedGameDay = { code: string; startsAt: Date };

/**
 * Create one game day, or every game day of a recurring batch, in one
 * transaction. The location row is locked while codes are numbered, so two
 * admins creating games at the same place and date get -02, -03 cleanly.
 */
export async function createGameDays(input: CreateGameDaysInput): Promise<Result<CreatedGameDay[], CreateGameDaysError>> {
  const dates = planDates({ startDate: input.startDate, recurring: input.recurring });
  if (dates.length === 0) return { ok: false, error: "no_dates" };
  const planned = dates.map((date) => ({ date, startsAt: startsAtFor(date, input.startTime) }));
  if (planned.some((game) => game.startsAt.getTime() <= input.now.getTime())) {
    return { ok: false, error: "in_the_past" };
  }

  const createdBy =
    input.creator.kind === "admin"
      ? { createdByAdminId: input.creator.adminId }
      : { createdByPlayerId: input.creator.playerId };

  return db().transaction(async (tx): Promise<Result<CreatedGameDay[], CreateGameDaysError>> => {
    let location: { id: string; code: string } | undefined;
    if ("locationId" in input.location) {
      [location] = await tx
        .select({ id: locations.id, code: locations.code })
        .from(locations)
        .where(eq(locations.id, input.location.locationId))
        .for("update");
      if (!location) return { ok: false, error: "location_not_found" };
    } else {
      const code = input.location.newLocation.code.toUpperCase();
      const [taken] = await tx.select({ id: locations.id }).from(locations).where(eq(locations.code, code)).limit(1);
      if (taken) return { ok: false, error: "location_code_taken" };
      [location] = await tx
        .insert(locations)
        .values({ name: input.location.newLocation.name, address: input.location.newLocation.address, code })
        .returning({ id: locations.id, code: locations.code });
    }

    const [series] = input.recurring
      ? await tx
          .insert(gameSeries)
          .values({ weekdays: input.recurring.weekdays, weeks: input.recurring.weeks, ...createdBy })
          .returning({ id: gameSeries.id })
      : [undefined];

    const created: CreatedGameDay[] = [];
    for (const game of planned) {
      const [{ maxSeq }] = await tx
        .select({ maxSeq: sql<number>`coalesce(max(${gameDays.seq}), 0)::int` })
        .from(gameDays)
        .where(and(eq(gameDays.locationId, location.id), eq(gameDays.localDate, game.date)));
      const seq = maxSeq + 1;
      const code = gameDayCode(game.date, location.code, seq);
      await tx.insert(gameDays).values({
        code,
        locationId: location.id,
        seriesId: series?.id ?? null,
        localDate: game.date,
        seq,
        startsAt: game.startsAt,
        rsvpClosesAt: rsvpClosesAt(game.startsAt),
        teamSize: input.teamSize,
        isPublic: input.isPublic,
        ...createdBy,
      });
      created.push({ code, startsAt: game.startsAt });
    }
    return { ok: true, value: created };
  });
}

export async function listLocations() {
  return db()
    .select({ id: locations.id, name: locations.name, address: locations.address, code: locations.code, isDefault: locations.isDefault })
    .from(locations)
    .orderBy(sql`${locations.isDefault} desc`, locations.name);
}
