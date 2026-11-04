"use server";

import { z } from "zod";
import { getAdminSession } from "@/lib/auth";
import { loadAdminGameDay, type AdminGameDay } from "@/lib/game-day/admin-load";
import { removeFromLine, restoreToLine, type AdminLineServiceError } from "@/lib/services/admin-line";
import { recordWinner, undoLastResult, type RecordWinnerError, type UndoError } from "@/lib/services/court";
import { setPlayersCanCreateGames } from "@/lib/services/settings";

export type LineActionResult = { ok: true; gameDay: AdminGameDay } | { ok: false; error: string; gameDay?: AdminGameDay };

const notAdmin = { ok: false as const, error: "Sign in as an admin to do that." };
const idsSchema = z.object({ code: z.string().trim().min(10).max(40), entryId: z.uuid() });

const lineErrors: Record<AdminLineServiceError, string> = {
  unknown_entry: "That player isn't on this game day anymore.",
  already_on_line: "They're already on the line.",
  host_not_on_line: "Put their host back on the line first.",
  game_day_not_found: "We couldn't find that game day.",
};

async function lineAction(
  input: { code: string; entryId: string },
  run: typeof removeFromLine,
): Promise<LineActionResult> {
  if (!(await getAdminSession())) return notAdmin;
  const { code, entryId } = idsSchema.parse(input);
  const result = await run({ code, entryId, now: new Date() });
  const gameDay = (await loadAdminGameDay(code)) ?? undefined;
  if (!result.ok) return { ok: false, error: lineErrors[result.error], gameDay };
  if (!gameDay) return { ok: false, error: lineErrors.game_day_not_found };
  return { ok: true, gameDay };
}

/** Take a player (or a +1) off the line. Their +1 goes too. */
export async function removeEntryAction(code: string, entryId: string): Promise<LineActionResult> {
  return lineAction({ code, entryId }, removeFromLine);
}

/** Undo a mistaken No: back to their original spot. */
export async function restoreEntryAction(code: string, entryId: string): Promise<LineActionResult> {
  return lineAction({ code, entryId }, restoreToLine);
}

const winnerErrors: Record<RecordWinnerError, string> = {
  game_day_not_found: "We couldn't find that game day.",
  not_confirmed: "Teams start once 10 are in.",
  stale: "That game was already recorded. Here's the latest.",
  game_day_closed: "This game day is over or was canceled.",
};

const winnerSchema = z.object({
  code: z.string().trim().min(10).max(40),
  gameNumber: z.number().int().min(1).max(999),
  winner: z.enum(["A", "B"]),
});

/** Who won? Winners stay on; the next 5 come up; other losers go to the end of the line. */
export async function recordWinnerAction(code: string, gameNumber: number, winner: "A" | "B"): Promise<LineActionResult> {
  if (!(await getAdminSession())) return notAdmin;
  const input = winnerSchema.parse({ code, gameNumber, winner });
  const result = await recordWinner({ ...input, now: new Date(), rng: Math.random });
  const gameDay = (await loadAdminGameDay(input.code)) ?? undefined;
  if (!result.ok) return { ok: false, error: winnerErrors[result.error], gameDay };
  if (!gameDay) return { ok: false, error: winnerErrors.game_day_not_found };
  return { ok: true, gameDay };
}

const undoErrors: Record<UndoError, string> = {
  game_day_not_found: "We couldn't find that game day.",
  nothing_to_undo: "There's no result to undo.",
  stale: "That result already changed. Here's the latest.",
};

/** Undo the most recent Who Won? tap. */
export async function undoResultAction(code: string, finishedGame: number): Promise<LineActionResult> {
  if (!(await getAdminSession())) return notAdmin;
  const input = z
    .object({ code: z.string().trim().min(10).max(40), finishedGame: z.number().int().min(1).max(999) })
    .parse({ code, finishedGame });
  const result = await undoLastResult(input);
  const gameDay = (await loadAdminGameDay(input.code)) ?? undefined;
  if (!result.ok) return { ok: false, error: undoErrors[result.error], gameDay };
  if (!gameDay) return { ok: false, error: undoErrors.game_day_not_found };
  return { ok: true, gameDay };
}

export async function setPlayersCanCreateGamesAction(enabled: boolean): Promise<{ ok: boolean; enabled: boolean; error?: string }> {
  if (!(await getAdminSession())) return { ...notAdmin, enabled: !enabled };
  const value = z.boolean().parse(enabled);
  await setPlayersCanCreateGames(value);
  return { ok: true, enabled: value };
}
