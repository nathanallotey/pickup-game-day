import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, type Tx } from "@/lib/db/client";
import { gameDays, lineEntries } from "@/lib/db/schema";
import { sizeRulesFor, type SizeRules } from "@/lib/line/game-size";
import { planLineEmails } from "@/lib/email/plan";
import { diffLine, type LineChange } from "@/lib/line/rsvp";
import { queueLineEmails } from "./email-queue";
import type { LineEntry } from "@/lib/line/types";

export type GameDayRow = typeof gameDays.$inferSelect;
type EntryRow = typeof lineEntries.$inferSelect;

/** Accept lowercase codes from hand-typed links, and `-01` as an alias for the first game of the day. */
export function normalizeGameDayCode(code: string): string {
  return decodeURIComponent(code).trim().toUpperCase().replace(/-01$/, "");
}

/**
 * Run `fn` in one transaction holding a row lock on the game day, so two
 * phones tapping at the same moment are applied one after the other.
 * Returns null if there's no such game day.
 */
export async function withLockedGameDay<T>(
  code: string,
  fn: (tx: Tx, gameDay: GameDayRow) => Promise<T>,
): Promise<T | null> {
  return db().transaction(async (tx) => {
    const [gameDay] = await tx
      .select()
      .from(gameDays)
      .where(eq(gameDays.code, normalizeGameDayCode(code)))
      .for("update");
    if (!gameDay) return null;
    return fn(tx, gameDay);
  });
}

/** Roster size and the one-size-smaller minimum, from the game day's game type (3, 4 or 5 on a side). */
export function sizeRules(gameDay: Pick<GameDayRow, "teamSize">): SizeRules {
  return sizeRulesFor(gameDay.teamSize);
}

/** Players needed to confirm this game day: 6, 8 or 10. */
export function rosterSize(gameDay: Pick<GameDayRow, "teamSize">): number {
  return sizeRules(gameDay).rosterSize;
}

export type LoadedLine = {
  rows: EntryRow[];
  entries: LineEntry[];
};

export async function loadLine(tx: Tx, gameDayId: string): Promise<LoadedLine> {
  const rows = await tx.select().from(lineEntries).where(eq(lineEntries.gameDayId, gameDayId));
  return { rows, entries: rows.map(toLineEntry) };
}

function toLineEntry(row: EntryRow): LineEntry {
  return { id: row.id, hostEntryId: row.hostEntryId, response: row.response, lineKey: row.lineKey };
}

/** Who a brand-new (or re-added) entry is. */
export type EntryIdentity = { playerId: string } | { firstName: string; lastName: string };

/** A saved line change, plus the emails it queued (send them after the transaction commits). */
export type SavedLineChange = LineChange & { queuedEmailIds: string[] };

/**
 * Write the entries that changed, update the game day's Confirmed flag, bump
 * its version (which is what Realtime clients listen for), and queue any
 * Game Confirmed / Spot Opened / You're In emails, all in the caller's
 * locked transaction.
 */
export async function saveLine(
  tx: Tx,
  gameDay: GameDayRow,
  before: LoadedLine,
  after: readonly LineEntry[],
  identities: ReadonlyMap<string, EntryIdentity>,
  now: Date,
  /** For entries an admin or creator adds by hand: marks new rows as added (source walk_in). */
  added?: { addedByAdminId: string | null },
): Promise<SavedLineChange> {
  const beforeById = new Map(before.rows.map((row) => [row.id, row]));

  for (const entry of after) {
    const existing = beforeById.get(entry.id);
    const identity = identities.get(entry.id);
    const names = identity && "firstName" in identity ? identity : undefined;

    if (!existing) {
      if (!identity) throw new Error(`New line entry ${entry.id} has no identity`);
      await tx.insert(lineEntries).values({
        id: entry.id,
        gameDayId: gameDay.id,
        playerId: "playerId" in identity ? identity.playerId : null,
        firstName: names?.firstName ?? null,
        lastName: names?.lastName ?? null,
        hostEntryId: entry.hostEntryId,
        response: entry.response,
        lineKey: entry.lineKey,
        respondedAt: now,
        ...(added ? { source: "walk_in" as const, addedByAdminId: added.addedByAdminId } : {}),
      });
      continue;
    }

    const changed =
      existing.response !== entry.response ||
      existing.lineKey?.getTime() !== entry.lineKey?.getTime() ||
      (names !== undefined && (names.firstName !== existing.firstName || names.lastName !== existing.lastName));
    if (changed) {
      await tx
        .update(lineEntries)
        .set({
          response: entry.response,
          lineKey: entry.lineKey,
          respondedAt: now,
          ...(names ? { firstName: names.firstName, lastName: names.lastName } : {}),
        })
        .where(eq(lineEntries.id, entry.id));
    }
  }

  const roster = rosterSize(gameDay);
  const change = diffLine(before.entries, after, roster);
  const plan = planLineEmails({
    change,
    confirmedEmailAlreadySent: gameDay.confirmedEmailSentAt !== null,
    version: gameDay.version + 1,
  });
  const queuedEmailIds = await queueLineEmails(tx, gameDay.id, plan, change, roster);
  await tx
    .update(gameDays)
    .set({
      isConfirmed: change.after.isConfirmed,
      version: sql`${gameDays.version} + 1`,
      ...(plan.marksConfirmedSent ? { confirmedEmailSentAt: now } : {}),
    })
    .where(eq(gameDays.id, gameDay.id));
  return { ...change, queuedEmailIds };
}
