import "server-only";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { gameDays, lineEntries } from "@/lib/db/schema";
import { canCheckIn } from "@/lib/line/arrival";
import { splitLine } from "@/lib/line/order";
import type { LineEntry, Result } from "@/lib/line/types";
import { loadLine, rosterSize, saveLine, withLockedGameDay, type EntryIdentity, type GameDayRow } from "./game-day";

export type ArrivalError =
  | "game_day_not_found"
  | "game_day_closed"
  | "check_in_closed"
  | "not_on_line"
  | "no_guest"
  | "unknown_entry"
  | "already_on_line";

type ArrivalResult = Result<{ entryId: string }, ArrivalError>;

const isActive = (gameDay: GameDayRow) => gameDay.status === "scheduled" || gameDay.status === "in_play";
const notFound: ArrivalResult = { ok: false, error: "game_day_not_found" };

/** Mark an entry here. Their first arrival time is kept if they were already marked present. */
async function markPresent(tx: Tx, entryId: string, alreadyPresent: boolean, now: Date) {
  if (alreadyPresent) return;
  await tx
    .update(lineEntries)
    .set({ attendance: "present", arrivedAt: now, queueKey: now, queueTiebreak: 0, courtState: "waiting" })
    .where(eq(lineEntries.id, entryId));
}

/** Every write bumps the version (phones refresh) and keeps Confirmed in sync with the line. */
async function touch(tx: Tx, gameDay: GameDayRow, entries: readonly LineEntry[]) {
  const split = splitLine(entries, rosterSize(gameDay));
  await tx
    .update(gameDays)
    .set({ isConfirmed: split.isConfirmed, version: sql`${gameDays.version} + 1` })
    .where(eq(gameDays.id, gameDay.id));
}

/**
 * A player taps "I'm here" (or "<guest> is here too"). Only inside the
 * check-in window, and only for people on the RSVP line (in or waiting).
 */
export async function checkIn(input: {
  code: string;
  playerId: string;
  who: "self" | "guest";
  now: Date;
}): Promise<ArrivalResult> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<ArrivalResult> => {
    if (!isActive(gameDay)) return { ok: false, error: "game_day_closed" };
    if (!canCheckIn(input.now, gameDay.startsAt)) return { ok: false, error: "check_in_closed" };

    const line = await loadLine(tx, gameDay.id);
    const onLine = new Set(splitLine(line.entries, rosterSize(gameDay)).ranked.map((entry) => entry.id));
    const own = line.rows.find((row) => row.playerId === input.playerId);
    if (!own || !onLine.has(own.id)) return { ok: false, error: "not_on_line" };

    const target = input.who === "self" ? own : line.rows.find((row) => row.hostEntryId === own.id);
    if (!target || !onLine.has(target.id)) return { ok: false, error: input.who === "self" ? "not_on_line" : "no_guest" };

    await markPresent(tx, target.id, target.attendance === "present", input.now);
    await touch(tx, gameDay, line.entries);
    return { ok: true, value: { entryId: target.id } };
  });
  return result ?? notFound;
}

/** Admin attendance checklist: mark someone here, or a no-show. Any time (no window). */
export async function setAttendance(input: {
  code: string;
  entryId: string;
  attendance: "present" | "no_show";
  now: Date;
}): Promise<ArrivalResult> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<ArrivalResult> => {
    if (!isActive(gameDay)) return { ok: false, error: "game_day_closed" };
    const line = await loadLine(tx, gameDay.id);
    const row = line.rows.find((candidate) => candidate.id === input.entryId);
    if (!row) return { ok: false, error: "unknown_entry" };
    const onLine = new Set(splitLine(line.entries, rosterSize(gameDay)).ranked.map((entry) => entry.id));
    if (!onLine.has(row.id)) return { ok: false, error: "not_on_line" };

    if (input.attendance === "present") {
      await markPresent(tx, row.id, row.attendance === "present", input.now);
    } else {
      // A no-show leaves the court line (and the court, from the next rotation on).
      await tx.update(lineEntries).set({ attendance: "no_show", courtState: "waiting" }).where(eq(lineEntries.id, row.id));
    }
    await touch(tx, gameDay, line.entries);
    return { ok: true, value: { entryId: row.id } };
  });
  return result ?? notFound;
}

/**
 * An admin (or the game day's creator) adds someone by hand, any time, even
 * after the RSVP cutoff: a registered player, or just a name. They go to the
 * end of the RSVP line like a new Yes (so the game day may confirm and the
 * usual emails go out). With `checkIn` they're also marked here now, at the
 * end of the arrival order; without it their check-in stays pending until
 * they tap "I'm here" or someone marks them here on the day.
 */
export async function addPlayer(input: {
  code: string;
  who: EntryIdentity;
  checkIn: boolean;
  /** The admin who added them; null when the game day's creator did. */
  adminId: string | null;
  now: Date;
}): Promise<Result<{ entryId: string; queuedEmailIds: string[] }, ArrivalError>> {
  const result = await withLockedGameDay(
    input.code,
    async (tx, gameDay): Promise<Result<{ entryId: string; queuedEmailIds: string[] }, ArrivalError>> => {
      if (!isActive(gameDay)) return { ok: false, error: "game_day_closed" };
      const line = await loadLine(tx, gameDay.id);
      const playerId = "playerId" in input.who ? input.who.playerId : null;
      const existing = playerId ? line.rows.find((row) => row.playerId === playerId) : undefined;
      if (existing?.response === "yes") return { ok: false, error: "already_on_line" };

      const entryId = existing?.id ?? randomUUID();
      const after: LineEntry[] = existing
        ? line.entries.map((entry) => (entry.id === entryId ? { ...entry, response: "yes", lineKey: input.now } : entry))
        : [...line.entries, { id: entryId, hostEntryId: null, response: "yes", lineKey: input.now }];
      const saved = await saveLine(tx, gameDay, line, after, new Map([[entryId, input.who]]), input.now, {
        addedByAdminId: input.adminId,
      });
      if (input.checkIn) await markPresent(tx, entryId, existing?.attendance === "present", input.now);
      return { ok: true, value: { entryId, queuedEmailIds: saved.queuedEmailIds } };
    },
  );
  return result ?? { ok: false, error: "game_day_not_found" };
}
