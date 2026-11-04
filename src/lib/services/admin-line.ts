import "server-only";
import { adminRemove, adminRestore, type AdminLineError } from "@/lib/line/admin";
import type { LineChange } from "@/lib/line/rsvp";
import type { Result } from "@/lib/line/types";
import { loadLine, saveLine, withLockedGameDay } from "./game-day";

export type AdminLineServiceError = AdminLineError | "game_day_not_found";

/** Admin: take someone (or a +1) off the line. Every open phone updates via the version bump. */
export async function removeFromLine(input: {
  code: string;
  entryId: string;
  now: Date;
}): Promise<Result<LineChange, AdminLineServiceError>> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<Result<LineChange, AdminLineServiceError>> => {
    const line = await loadLine(tx, gameDay.id);
    const after = adminRemove(line.entries, input.entryId);
    if (!after.ok) return after;
    return { ok: true, value: await saveLine(tx, gameDay, line, after.value, new Map(), input.now) };
  });
  return result ?? { ok: false, error: "game_day_not_found" };
}

/** Admin: undo a mistaken No by putting them back in their original spot. */
export async function restoreToLine(input: {
  code: string;
  entryId: string;
  now: Date;
}): Promise<Result<LineChange, AdminLineServiceError>> {
  const result = await withLockedGameDay(input.code, async (tx, gameDay): Promise<Result<LineChange, AdminLineServiceError>> => {
    const line = await loadLine(tx, gameDay.id);
    const after = adminRestore(line.entries, { entryId: input.entryId, now: input.now });
    if (!after.ok) return after;
    return { ok: true, value: await saveLine(tx, gameDay, line, after.value, new Map(), input.now) };
  });
  return result ?? { ok: false, error: "game_day_not_found" };
}
