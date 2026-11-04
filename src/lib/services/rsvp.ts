import "server-only";
import { randomUUID } from "node:crypto";
import { addGuest, removeGuest, sayNo, sayYes, type RsvpError } from "@/lib/line/rsvp";
import type { LineEntry, Result } from "@/lib/line/types";
import { loadLine, saveLine, withLockedGameDay, type SavedLineChange, type EntryIdentity, type GameDayRow } from "./game-day";

export type RsvpServiceError = RsvpError | "game_day_not_found" | "game_day_closed" | "not_on_line";

type ServiceResult = Result<SavedLineChange, RsvpServiceError>;

function isActive(gameDay: GameDayRow): boolean {
  return gameDay.status === "scheduled" || gameDay.status === "in_play";
}

const notFound: ServiceResult = { ok: false, error: "game_day_not_found" };

/** I'm In / I'm Out for a registered player. */
export async function respond(input: {
  code: string;
  playerId: string;
  response: "yes" | "no";
  now: Date;
}): Promise<ServiceResult> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<ServiceResult> => {
    if (!isActive(gameDay)) return { ok: false, error: "game_day_closed" };
    const line = await loadLine(tx, gameDay.id);
    const existing = line.rows.find((row) => row.playerId === input.playerId);
    const entryId = existing?.id ?? randomUUID();
    const identities = new Map<string, EntryIdentity>([[entryId, { playerId: input.playerId }]]);

    let after: Result<LineEntry[], RsvpError>;
    if (input.response === "yes") {
      after = sayYes(line.entries, { entryId, now: input.now, rsvpClosesAt: gameDay.rsvpClosesAt });
    } else if (existing) {
      after = sayNo(line.entries, { entryId });
    } else {
      // Never said Yes: record the No so the page can show "You're out".
      after = { ok: true, value: [...line.entries, { id: entryId, hostEntryId: null, response: "no", lineKey: null }] };
    }
    if (!after.ok) return after;
    return { ok: true, value: await saveLine(tx, gameDay, line, after.value, identities, input.now) };
  });
  return result ?? notFound;
}

/** Bring a +1. The host must already be on the line. */
export async function bringGuest(input: {
  code: string;
  playerId: string;
  firstName: string;
  lastName: string;
  now: Date;
}): Promise<ServiceResult> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<ServiceResult> => {
    if (!isActive(gameDay)) return { ok: false, error: "game_day_closed" };
    const line = await loadLine(tx, gameDay.id);
    const host = line.rows.find((row) => row.playerId === input.playerId);
    if (!host) return { ok: false, error: "not_on_line" };

    const added = addGuest(line.entries, {
      hostEntryId: host.id,
      newGuestId: randomUUID(),
      now: input.now,
      rsvpClosesAt: gameDay.rsvpClosesAt,
    });
    if (!added.ok) return added;
    const identities = new Map<string, EntryIdentity>([
      [added.value.guestId, { firstName: input.firstName, lastName: input.lastName }],
    ]);
    return { ok: true, value: await saveLine(tx, gameDay, line, added.value.entries, identities, input.now) };
  });
  return result ?? notFound;
}

/** Take back a +1. */
export async function dropGuest(input: { code: string; playerId: string; now: Date }): Promise<ServiceResult> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<ServiceResult> => {
    if (!isActive(gameDay)) return { ok: false, error: "game_day_closed" };
    const line = await loadLine(tx, gameDay.id);
    const host = line.rows.find((row) => row.playerId === input.playerId);
    if (!host) return { ok: false, error: "not_on_line" };
    const removed = removeGuest(line.entries, { hostEntryId: host.id });
    if (!removed.ok) return removed;
    return { ok: true, value: await saveLine(tx, gameDay, line, removed.value, new Map(), input.now) };
  });
  return result ?? notFound;
}
