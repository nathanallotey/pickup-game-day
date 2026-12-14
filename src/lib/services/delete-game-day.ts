import "server-only";
import { eq } from "drizzle-orm";
import { gameDays } from "@/lib/db/schema";
import type { Result } from "@/lib/line/types";
import { withLockedGameDay } from "./game-day";

export type DeleteGameDayError = "game_day_not_found";

/**
 * Delete a game day for good: its line, games, scores and email log go with it
 * (all cascade from game_days). Nobody is emailed. The code is freed, so the
 * same date + location can be created again. Takes the same row lock as every
 * other write, so it waits for anything in flight on this game day.
 */
export async function deleteGameDay(input: { code: string }): Promise<Result<{ code: string }, DeleteGameDayError>> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<Result<{ code: string }, DeleteGameDayError>> => {
    await tx.delete(gameDays).where(eq(gameDays.id, gameDay.id));
    return { ok: true, value: { code: gameDay.code } };
  });
  return result ?? { ok: false, error: "game_day_not_found" };
}
