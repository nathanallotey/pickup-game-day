import "server-only";
import { eq } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { emailLog, lineEntries, players } from "@/lib/db/schema";
import type { EmailPlan } from "@/lib/email/plan";
import type { EmailDetails } from "@/lib/email/templates";
import type { LineChange } from "@/lib/line/rsvp";
import { shortName } from "@/lib/game-day/public-state";

/**
 * Record the planned emails in email_log, inside the caller's transaction (the
 * same one that changed the line, holding the game day lock). The unique
 * (game_day, player, kind, dedupe_key) key means each email can only ever be
 * queued once, even if two phones tap at the same moment or a request is retried.
 * Returns the ids of rows actually inserted; send them after the transaction commits.
 */
export async function queueLineEmails(
  tx: Tx,
  gameDayId: string,
  plan: EmailPlan,
  change: LineChange,
  rosterSize: number,
): Promise<string[]> {
  if (plan.emails.length === 0) return [];

  const rows = await tx
    .select({
      entryId: lineEntries.id,
      playerId: lineEntries.playerId,
      email: players.email,
      playerFirst: players.firstName,
      playerLast: players.lastName,
      entryFirst: lineEntries.firstName,
      entryLast: lineEntries.lastName,
    })
    .from(lineEntries)
    .leftJoin(players, eq(players.id, lineEntries.playerId))
    .where(eq(lineEntries.gameDayId, gameDayId));
  const byEntry = new Map(rows.map((row) => [row.entryId, row]));
  const nameOf = (entryId: string) => {
    const row = byEntry.get(entryId);
    return row ? shortName(row.playerFirst ?? row.entryFirst ?? "Someone", row.playerLast ?? row.entryLast ?? "") : "Someone";
  };

  const details: EmailDetails = {
    droppedNames: plan.droppedEntryIds.map(nameOf),
    movedUpNames: plan.movedUpEntryIds.map(nameOf),
    count: change.after.count,
    rosterSize,
  };

  // Only registered players who gave an email. (+1 guests have no player record.)
  const values = plan.emails.flatMap((email) => {
    const row = byEntry.get(email.entryId);
    if (!row?.playerId || !row.email) return [];
    return [{ gameDayId, playerId: row.playerId, kind: email.kind, dedupeKey: email.dedupeKey, payload: details }];
  });
  if (values.length === 0) return [];

  const inserted = await tx.insert(emailLog).values(values).onConflictDoNothing().returning({ id: emailLog.id });
  return inserted.map((row) => row.id);
}
