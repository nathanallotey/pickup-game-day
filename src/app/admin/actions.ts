"use server";

import { z } from "zod";
import { getAdminSession, getGameDayManager } from "@/lib/auth";
import { loadAdminGameDay, type AdminGameDay } from "@/lib/game-day/admin-load";
import { removeFromLine, restoreToLine, type AdminLineServiceError } from "@/lib/services/admin-line";
import { addPlayer, setAttendance, type ArrivalError } from "@/lib/services/arrival";
import {
  recordWinner,
  setFourOnFour,
  setScore,
  setTeams,
  undoLastResult,
  type RecordWinnerError,
  type SetScoreError,
  type SetTeamsError,
  type UndoError,
} from "@/lib/services/court";
import { deleteGameDay } from "@/lib/services/delete-game-day";
import { updateGameDaySettings, type UpdateGameDayError } from "@/lib/services/game-day-settings";
import { setPlayersCanCreateGames } from "@/lib/services/settings";
import { sendAfter, sendEmail } from "@/lib/email/send";
import { renderEmail } from "@/lib/email/templates";
import { emailEnv } from "@/lib/env";
import { sampleEmailGameDay } from "@/lib/email/sample";

export type LineActionResult = { ok: true; gameDay: AdminGameDay } | { ok: false; error: string; gameDay?: AdminGameDay };

const notAdmin = { ok: false as const, error: "Sign in as an admin to do that." };
const notManager = { ok: false as const, error: "Sign in as an admin, or as the player who created this game day, to do that." };
const codeSchema = z.string().trim().min(10).max(40);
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
  sendAfter(result);
  const gameDay = (await loadAdminGameDay(code)) ?? undefined;
  if (!result.ok) return { ok: false, error: lineErrors[result.error], gameDay };
  if (!gameDay) return { ok: false, error: lineErrors.game_day_not_found };
  return { ok: true, gameDay };
}

/** Take a player (or a +1) off the line. Their +1 goes too. */
/**
 * The fresh manage-page state for whoever is running the game day. Admins and
 * creators see the same view (names only; the add-player picker lists
 * registered players by name).
 */
async function loadFor(code: string): Promise<AdminGameDay | undefined> {
  return (await loadAdminGameDay(code)) ?? undefined;
}

export async function removeEntryAction(code: string, entryId: string): Promise<LineActionResult> {
  return lineAction({ code, entryId }, removeFromLine);
}

/** Undo a mistaken No: back to their original spot. */
export async function restoreEntryAction(code: string, entryId: string): Promise<LineActionResult> {
  return lineAction({ code, entryId }, restoreToLine);
}

const winnerErrors: Record<RecordWinnerError, string> = {
  game_day_not_found: "We couldn't find that game day.",
  not_enough_here: "Game 1 starts once enough players have checked in.",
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
  const input = winnerSchema.parse({ code, gameNumber, winner });
  const manager = await getGameDayManager(input.code);
  if (!manager) return notManager;
  const result = await recordWinner({ ...input, now: new Date(), rng: Math.random });
  const gameDay = await loadFor(input.code);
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
  const input = z.object({ code: codeSchema, finishedGame: z.number().int().min(1).max(999) }).parse({ code, finishedGame });
  const manager = await getGameDayManager(input.code);
  if (!manager) return notManager;
  const result = await undoLastResult(input);
  const gameDay = await loadFor(input.code);
  if (!result.ok) return { ok: false, error: undoErrors[result.error], gameDay };
  if (!gameDay) return { ok: false, error: undoErrors.game_day_not_found };
  return { ok: true, gameDay };
}

const arrivalErrors: Record<ArrivalError, string> = {
  game_day_not_found: "We couldn't find that game day.",
  game_day_closed: "This game day is over or was canceled.",
  check_in_closed: "Check-in is closed.",
  not_on_line: "They're not on the line. Add them as a player instead.",
  no_guest: "They don't have a +1.",
  unknown_entry: "That player isn't on this game day anymore.",
  already_on_line: "They're already on the line. Mark them here instead.",
};

/** Attendance checklist (admins and the creator): mark someone here (joins the court line now) or a no-show. */
export async function setAttendanceAction(
  code: string,
  entryId: string,
  attendance: "present" | "no_show",
): Promise<LineActionResult> {
  const input = idsSchema.extend({ attendance: z.enum(["present", "no_show"]) }).parse({ code, entryId, attendance });
  const manager = await getGameDayManager(input.code);
  if (!manager) return notManager;
  const result = await setAttendance({ ...input, now: new Date() });
  const gameDay = await loadFor(input.code);
  if (!result.ok) return { ok: false, error: arrivalErrors[result.error], gameDay };
  if (!gameDay) return { ok: false, error: arrivalErrors.game_day_not_found };
  return { ok: true, gameDay };
}

const addPlayerSchema = z.object({
  code: codeSchema,
  who: z.union([
    z.object({ playerId: z.uuid() }),
    z.object({
      firstName: z.string().trim().min(1, "Enter a first name").max(50),
      lastName: z.string().trim().min(1, "Enter a last name").max(50),
    }),
  ]),
  checkIn: z.boolean(),
});

/**
 * Admins and the creator add someone by hand (any time, even after the cutoff):
 * a registered player or just a name. Check-in stays pending unless `checkIn`.
 */
export async function addPlayerAction(code: string, who: unknown, checkIn: boolean): Promise<LineActionResult> {
  const parsed = addPlayerSchema.safeParse({ code, who, checkIn });
  if (!parsed.success) return { ok: false, error: "Pick a player or enter a first and last name." };
  const manager = await getGameDayManager(parsed.data.code);
  if (!manager) return notManager;
  const result = await addPlayer({ ...parsed.data, adminId: manager.kind === "admin" ? manager.adminId : null, now: new Date() });
  sendAfter(result);
  const gameDay = await loadFor(parsed.data.code);
  if (!result.ok) return { ok: false, error: arrivalErrors[result.error], gameDay };
  if (!gameDay) return { ok: false, error: arrivalErrors.game_day_not_found };
  return { ok: true, gameDay };
}

/** Run one size smaller (4 on 4 in a 5-on-5 game day) while not enough are here for full size. */
export async function setFourOnFourAction(code: string, enabled: boolean): Promise<LineActionResult> {
  const input = z.object({ code: codeSchema, enabled: z.boolean() }).parse({ code, enabled });
  const manager = await getGameDayManager(input.code);
  if (!manager) return notManager;
  const result = await setFourOnFour(input);
  const gameDay = await loadFor(input.code);
  if (!result.ok || !gameDay) return { ok: false, error: "We couldn't find that game day.", gameDay };
  return { ok: true, gameDay };
}

const setTeamsErrors: Record<SetTeamsError, string> = {
  game_day_not_found: "We couldn't find that game day.",
  game_day_closed: "This game day is over or was canceled.",
  stale: "The game changed while you were editing. Here's the latest.",
  empty_team: "Each team needs at least one player.",
  team_too_big: "Too many players on a team for this game type.",
  duplicate_player: "Someone is on both teams.",
  not_here: "Everyone on a team has to be checked in. Mark them here first.",
};

const setTeamsSchema = z.object({
  code: z.string().trim().min(10).max(40),
  gameNumber: z.number().int().min(1).max(999),
  teamA: z.array(z.uuid()).max(10),
  teamB: z.array(z.uuid()).max(10),
});

/** Admin sets the teams by hand for game 1 or the game on court. */
export async function setTeamsAction(
  code: string,
  gameNumber: number,
  teamA: string[],
  teamB: string[],
): Promise<LineActionResult> {
  const input = setTeamsSchema.parse({ code, gameNumber, teamA, teamB });
  const manager = await getGameDayManager(input.code);
  if (!manager) return notManager;
  const result = await setTeams({ ...input, now: new Date() });
  const gameDay = await loadFor(input.code);
  if (!result.ok) return { ok: false, error: setTeamsErrors[result.error], gameDay };
  if (!gameDay) return { ok: false, error: setTeamsErrors.game_day_not_found };
  return { ok: true, gameDay };
}

const scoreErrors: Record<SetScoreError, string> = {
  game_day_not_found: "We couldn't find that game day.",
  game_day_closed: "This game day is over or was canceled.",
  stale: "That game already finished. Here's the latest.",
  not_enough_here: "Game 1 starts once enough players have checked in.",
  invalid_score: "Scores are whole numbers from 0 to 999.",
};

const scoreSchema = z.object({
  code: codeSchema,
  gameNumber: z.number().int().min(1).max(999),
  scoreA: z.number().int().min(0).max(999),
  scoreB: z.number().int().min(0).max(999),
});

/** Keep score for the game on court. Admins, or the player who created the game day. */
export async function setScoreAction(code: string, gameNumber: number, scoreA: number, scoreB: number): Promise<LineActionResult> {
  const parsed = scoreSchema.safeParse({ code, gameNumber, scoreA, scoreB });
  if (!parsed.success) return { ok: false, error: scoreErrors.invalid_score };
  const manager = await getGameDayManager(parsed.data.code);
  if (!manager) return notManager;
  const result = await setScore({ ...parsed.data, now: new Date() });
  const gameDay = await loadFor(parsed.data.code);
  if (!result.ok) return { ok: false, error: scoreErrors[result.error], gameDay };
  if (!gameDay) return { ok: false, error: scoreErrors.game_day_not_found };
  return { ok: true, gameDay };
}

const updateErrors: Record<UpdateGameDayError, string> = {
  game_day_not_found: "We couldn't find that game day.",
  game_day_closed: "This game day is over or was canceled.",
};

const updateSchema = z.object({
  code: codeSchema,
  teamSize: z.union([z.literal(3), z.literal(4), z.literal(5)]),
  isPublic: z.boolean(),
});

/** Admin changes the game type (3, 4 or 5 on a side) or whether the game day is public. */
export async function updateGameDayAction(code: string, teamSize: number, isPublic: boolean): Promise<LineActionResult> {
  if (!(await getAdminSession())) return notAdmin;
  const parsed = updateSchema.safeParse({ code, teamSize, isPublic });
  if (!parsed.success) return { ok: false, error: "Pick 3 on 3, 4 on 4 or 5 on 5." };
  const result = await updateGameDaySettings({ ...parsed.data, now: new Date() });
  sendAfter(result);
  const gameDay = (await loadAdminGameDay(parsed.data.code)) ?? undefined;
  if (!result.ok) return { ok: false, error: updateErrors[result.error], gameDay };
  if (!gameDay) return { ok: false, error: updateErrors.game_day_not_found };
  return { ok: true, gameDay };
}

/**
 * Delete a game day for good (admins, or the player who created it). Its line,
 * games and scores go with it, and nobody is emailed. Returns where to go next.
 */
export async function deleteGameDayAction(code: string): Promise<{ ok: true; redirectTo: string } | { ok: false; error: string }> {
  const parsed = codeSchema.safeParse(code);
  if (!parsed.success) return { ok: false, error: "We couldn't find that game day." };
  const manager = await getGameDayManager(parsed.data);
  if (!manager) return notManager;
  const result = await deleteGameDay({ code: parsed.data });
  if (!result.ok) return { ok: false, error: "That game day was already deleted." };
  return { ok: true, redirectTo: manager.kind === "admin" ? "/admin" : "/new" };
}

export async function setPlayersCanCreateGamesAction(enabled: boolean): Promise<{ ok: boolean; enabled: boolean; error?: string }> {
  if (!(await getAdminSession())) return { ...notAdmin, enabled: !enabled };
  const value = z.boolean().parse(enabled);
  await setPlayersCanCreateGames(value);
  return { ok: true, enabled: value };
}

/**
 * Send one sample email (Game Confirmed / Spot Opened / You're In) to any
 * address, using the next upcoming game day. Not logged, not tied to the line.
 * Returns Resend's exact error so setup problems are easy to fix.
 */
export async function sendTestEmailAction(
  to: string,
  kind: "confirmed" | "someone_dropped" | "youre_in",
): Promise<{ ok: true; id: string; from: string } | { ok: false; error: string }> {
  const admin = await getAdminSession();
  if (!admin) return notAdmin;
  const parsed = z
    .object({ to: z.email("Enter a valid email"), kind: z.enum(["confirmed", "someone_dropped", "youre_in"]) })
    .safeParse({ to: to.trim(), kind });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the email address." };

  const sample = await sampleEmailGameDay();
  const email = renderEmail(parsed.data.kind, {
    firstName: "Test",
    gameDay: sample,
    details: { droppedNames: ["Andre C."], movedUpNames: ["Luis H."], count: 10, rosterSize: 10 },
  });
  const result = await sendEmail(parsed.data.to, { ...email, subject: `[Test] ${email.subject}` });
  if (!result.ok) return result;
  let from = "";
  try {
    from = emailEnv().EMAIL_FROM;
  } catch {}
  return { ok: true, id: result.id, from };
}

/** Render a sample email for the Settings preview (nothing is sent). */
export async function previewEmailAction(
  kind: "confirmed" | "someone_dropped" | "youre_in",
): Promise<{ ok: true; subject: string; html: string } | { ok: false; error: string }> {
  if (!(await getAdminSession())) return notAdmin;
  const parsedKind = z.enum(["confirmed", "someone_dropped", "youre_in"]).parse(kind);
  const email = renderEmail(parsedKind, {
    firstName: "Test",
    gameDay: await sampleEmailGameDay(),
    details: { droppedNames: ["Andre C."], movedUpNames: ["Luis H."], count: 10, rosterSize: 10 },
  });
  return { ok: true, subject: email.subject, html: email.html };
}
