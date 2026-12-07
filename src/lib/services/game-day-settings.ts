import "server-only";
import { eq, sql } from "drizzle-orm";
import { gameDays } from "@/lib/db/schema";
import { planLineEmails } from "@/lib/email/plan";
import type { GameTeamSize } from "@/lib/line/constants";
import { diffRosterChange } from "@/lib/line/rsvp";
import type { Result } from "@/lib/line/types";
import { queueLineEmails } from "./email-queue";
import { loadLine, rosterSize, withLockedGameDay } from "./game-day";

export type UpdateGameDayError = "game_day_not_found" | "game_day_closed";

/**
 * An admin changes a game day's game type (3, 4 or 5 on a side) and whether
 * it's public. A new game type re-splits the RSVP line at the new roster size
 * (6, 8 or 10): the game day may confirm or unconfirm, and anyone who moves up
 * from waiting gets a You're In email (Game Confirmed still goes out only once).
 * Games already played keep their size; the next game uses the new one.
 */
export async function updateGameDaySettings(input: {
  code: string;
  teamSize: GameTeamSize;
  isPublic: boolean;
  now: Date;
}): Promise<Result<{ queuedEmailIds: string[] }, UpdateGameDayError>> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<Result<{ queuedEmailIds: string[] }, UpdateGameDayError>> => {
    if (gameDay.status === "canceled" || gameDay.status === "finished") return { ok: false, error: "game_day_closed" };

    const version = gameDay.version + 1;
    let queuedEmailIds: string[] = [];
    let isConfirmed = gameDay.isConfirmed;
    let marksConfirmedSent = false;

    if (input.teamSize !== gameDay.teamSize) {
      const line = await loadLine(tx, gameDay.id);
      const newRoster = rosterSize({ teamSize: input.teamSize });
      const change = diffRosterChange(line.entries, rosterSize(gameDay), newRoster);
      const plan = planLineEmails({ change, confirmedEmailAlreadySent: gameDay.confirmedEmailSentAt !== null, version });
      queuedEmailIds = await queueLineEmails(tx, gameDay.id, plan, change, newRoster);
      isConfirmed = change.after.isConfirmed;
      marksConfirmedSent = plan.marksConfirmedSent;
    }

    await tx
      .update(gameDays)
      .set({
        teamSize: input.teamSize,
        isPublic: input.isPublic,
        isConfirmed,
        version: sql`${gameDays.version} + 1`,
        updatedAt: input.now,
        ...(marksConfirmedSent ? { confirmedEmailSentAt: input.now } : {}),
      })
      .where(eq(gameDays.id, gameDay.id));
    return { ok: true, value: { queuedEmailIds } };
  });
  return result ?? { ok: false, error: "game_day_not_found" };
}
