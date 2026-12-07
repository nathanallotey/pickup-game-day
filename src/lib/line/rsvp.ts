import { ROSTER_SIZE } from "./constants";
import { canSayYes } from "./cutoff";
import { splitLine, type LineSplit } from "./order";
import type { LineEntry, Result } from "./types";

export type RsvpError =
  | "rsvp_closed"
  | "unknown_entry"
  | "guest_cannot_bring_guest"
  | "host_not_on_line"
  | "guest_limit";

type Clock = { now: Date; rsvpClosesAt: Date };

/**
 * Say Yes. A new player is added at the end of the line; someone already on
 * the line keeps their spot; someone who said No earlier goes to the end.
 * Blocked after the RSVP cutoff.
 */
export function sayYes(
  entries: readonly LineEntry[],
  { entryId, now, rsvpClosesAt }: { entryId: string } & Clock,
): Result<LineEntry[], RsvpError> {
  if (!canSayYes(now, rsvpClosesAt)) return { ok: false, error: "rsvp_closed" };

  const existing = entries.find((entry) => entry.id === entryId);
  if (!existing) {
    return {
      ok: true,
      value: [...entries, { id: entryId, hostEntryId: null, response: "yes", lineKey: now }],
    };
  }
  if (existing.hostEntryId !== null) return { ok: false, error: "guest_cannot_bring_guest" };
  if (existing.response === "yes") return { ok: true, value: [...entries] };

  return {
    ok: true,
    value: entries.map((entry) =>
      entry.id === entryId ? { ...entry, response: "yes", lineKey: now } : entry,
    ),
  };
}

/**
 * Say No. Allowed any time, including after the cutoff. A player's +1 drops
 * with them. Everyone behind moves up because order is derived.
 * `lineKey` is kept (it's ignored while the response is No) so an admin can
 * put someone back in their original spot after a mistaken No.
 */
export function sayNo(
  entries: readonly LineEntry[],
  { entryId }: { entryId: string },
): Result<LineEntry[], RsvpError> {
  if (!entries.some((entry) => entry.id === entryId)) return { ok: false, error: "unknown_entry" };
  return {
    ok: true,
    value: entries.map((entry) =>
      entry.id === entryId || entry.hostEntryId === entryId ? { ...entry, response: "no" } : entry,
    ),
  };
}

/**
 * Add a +1. The host must be on the line, and may have one active guest.
 * The guest goes to the end of the line at the moment they're added
 * (directly behind the host when added in the same moment as the host's Yes).
 * A host who re-adds a dropped guest reuses that guest's entry.
 */
export function addGuest(
  entries: readonly LineEntry[],
  { hostEntryId, newGuestId, now, rsvpClosesAt }: { hostEntryId: string; newGuestId: string } & Clock,
): Result<{ entries: LineEntry[]; guestId: string }, RsvpError> {
  if (!canSayYes(now, rsvpClosesAt)) return { ok: false, error: "rsvp_closed" };

  const host = entries.find((entry) => entry.id === hostEntryId);
  if (!host) return { ok: false, error: "unknown_entry" };
  if (host.hostEntryId !== null) return { ok: false, error: "guest_cannot_bring_guest" };
  if (host.response !== "yes") return { ok: false, error: "host_not_on_line" };

  const existingGuest = entries.find((entry) => entry.hostEntryId === hostEntryId);
  if (existingGuest?.response === "yes") return { ok: false, error: "guest_limit" };

  if (existingGuest) {
    return {
      ok: true,
      value: {
        guestId: existingGuest.id,
        entries: entries.map((entry) =>
          entry.id === existingGuest.id ? { ...entry, response: "yes", lineKey: now } : entry,
        ),
      },
    };
  }
  return {
    ok: true,
    value: {
      guestId: newGuestId,
      entries: [...entries, { id: newGuestId, hostEntryId, response: "yes", lineKey: now }],
    },
  };
}

/** Take back a +1. The host keeps their spot. */
export function removeGuest(
  entries: readonly LineEntry[],
  { hostEntryId }: { hostEntryId: string },
): Result<LineEntry[], RsvpError> {
  const guest = entries.find((entry) => entry.hostEntryId === hostEntryId);
  if (!guest) return { ok: false, error: "unknown_entry" };
  return sayNo(entries, { entryId: guest.id });
}

export type LineEvent =
  | { type: "became_confirmed" }
  | { type: "became_unconfirmed" }
  /** Someone who was in the first 10 is no longer on the line. */
  | { type: "dropped_from_in"; entryId: string }
  /** Someone who was waiting is now in the first 10. */
  | { type: "moved_up"; entryId: string }
  /** Someone who was in the first 10 is now waiting (only an admin restoring an earlier spot does this). */
  | { type: "bumped_to_waiting"; entryId: string };

export type LineChange = {
  before: LineSplit;
  after: LineSplit;
  events: LineEvent[];
};

/**
 * Compare the line before and after a change and report what happened.
 * Services turn these events into emails ("someone dropped" goes out only
 * when `before.isConfirmed`).
 */
export function diffLine(
  beforeEntries: readonly LineEntry[],
  afterEntries: readonly LineEntry[],
  rosterSize = ROSTER_SIZE,
): LineChange {
  return diffSplits(splitLine(beforeEntries, rosterSize), splitLine(afterEntries, rosterSize));
}

/**
 * The game type changed (say 5 on 5 → 4 on 4): the same line, split at a new
 * roster size. Shrinking can confirm the game day; growing can move people to
 * waiting or unconfirm it. Nobody drops.
 */
export function diffRosterChange(entries: readonly LineEntry[], rosterBefore: number, rosterAfter: number): LineChange {
  return diffSplits(splitLine(entries, rosterBefore), splitLine(entries, rosterAfter));
}

function diffSplits(before: LineSplit, after: LineSplit): LineChange {
  const afterIds = new Set(after.ranked.map((entry) => entry.id));
  const beforeInIds = new Set(before.inLine.map((entry) => entry.id));
  const beforeWaitingIds = new Set(before.waiting.map((entry) => entry.id));

  const events: LineEvent[] = [];
  if (!before.isConfirmed && after.isConfirmed) events.push({ type: "became_confirmed" });
  if (before.isConfirmed && !after.isConfirmed) events.push({ type: "became_unconfirmed" });

  const afterWaitingIds = new Set(after.waiting.map((entry) => entry.id));
  for (const entry of before.inLine) {
    if (!afterIds.has(entry.id)) events.push({ type: "dropped_from_in", entryId: entry.id });
    else if (afterWaitingIds.has(entry.id)) events.push({ type: "bumped_to_waiting", entryId: entry.id });
  }
  for (const entry of after.inLine) {
    if (!beforeInIds.has(entry.id) && beforeWaitingIds.has(entry.id)) {
      events.push({ type: "moved_up", entryId: entry.id });
    }
  }
  return { before, after, events };
}
