/**
 * Who gets which email after a change to the line. Pure: works from the
 * LineChange that every line write already produces.
 *
 *  - Game Confirmed ("confirmed"): everyone in the first 10, the first time the
 *    game day reaches 10. Never again for that game day.
 *  - Spot Opened ("someone_dropped"): when someone in the first 10 drops, to
 *    the confirmed players who are still in (not the person who moved up).
 *  - You're In ("youre_in"): to whoever moved up from the waiting list.
 *
 * Guests and players without an email are filtered out when queuing.
 */
import type { LineChange } from "@/lib/line/rsvp";

export type EmailKind = "confirmed" | "someone_dropped" | "youre_in";

export type PlannedEmail = {
  kind: EmailKind;
  /** Line entry to email (mapped to a player when queued). */
  entryId: string;
  /**
   * With (game day, player, kind) this must be unique in email_log, so an email
   * can only ever be queued once. "first" for Game Confirmed; the game day
   * version of the change for the others (one email per change).
   */
  dedupeKey: string;
};

export type EmailPlan = {
  emails: PlannedEmail[];
  /** The Game Confirmed emails are going out: mark the game day so they never go again. */
  marksConfirmedSent: boolean;
  /** For the Spot Opened / You're In text. */
  droppedEntryIds: string[];
  movedUpEntryIds: string[];
};

export function planLineEmails({
  change,
  confirmedEmailAlreadySent,
  version,
}: {
  change: LineChange;
  confirmedEmailAlreadySent: boolean;
  /** The game day's version after this change: identifies the change. */
  version: number;
}): EmailPlan {
  const emails: PlannedEmail[] = [];
  const dropped = change.events.flatMap((e) => (e.type === "dropped_from_in" ? [e.entryId] : []));
  const movedUp = change.events.flatMap((e) => (e.type === "moved_up" ? [e.entryId] : []));

  const becameConfirmed = change.events.some((e) => e.type === "became_confirmed");
  const marksConfirmedSent = becameConfirmed && !confirmedEmailAlreadySent;
  if (marksConfirmedSent) {
    for (const entry of change.after.inLine) emails.push({ kind: "confirmed", entryId: entry.id, dedupeKey: "first" });
  }

  if (dropped.length > 0 && change.before.isConfirmed) {
    const beforeIn = new Set(change.before.inLine.map((entry) => entry.id));
    for (const entry of change.after.inLine) {
      if (beforeIn.has(entry.id)) emails.push({ kind: "someone_dropped", entryId: entry.id, dedupeKey: `v${version}` });
    }
  }

  for (const entryId of movedUp) emails.push({ kind: "youre_in", entryId, dedupeKey: `v${version}` });

  return { emails, marksConfirmedSent, droppedEntryIds: dropped, movedUpEntryIds: movedUp };
}
