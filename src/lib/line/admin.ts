import { sayNo } from "./rsvp";
import type { LineEntry, Result } from "./types";

export type AdminLineError = "unknown_entry" | "already_on_line" | "host_not_on_line";

/** An admin takes someone off the line (their +1 goes too). Same as them tapping I'm Out. */
export function adminRemove(entries: readonly LineEntry[], entryId: string): Result<LineEntry[], AdminLineError> {
  const result = sayNo(entries, { entryId });
  return result.ok ? result : { ok: false, error: "unknown_entry" };
}

/**
 * An admin fixes a mistaken No: put them back in the spot they had when they
 * first said Yes. Someone who never said Yes goes to the end. Admins aren't
 * bound by the RSVP cutoff. A guest can only come back if their host is on the line.
 */
export function adminRestore(
  entries: readonly LineEntry[],
  { entryId, now }: { entryId: string; now: Date },
): Result<LineEntry[], AdminLineError> {
  const entry = entries.find((candidate) => candidate.id === entryId);
  if (!entry) return { ok: false, error: "unknown_entry" };
  if (entry.response === "yes") return { ok: false, error: "already_on_line" };
  if (entry.hostEntryId !== null) {
    const host = entries.find((candidate) => candidate.id === entry.hostEntryId);
    if (host?.response !== "yes") return { ok: false, error: "host_not_on_line" };
  }
  return {
    ok: true,
    value: entries.map((candidate) =>
      candidate.id === entryId ? { ...candidate, response: "yes", lineKey: candidate.lineKey ?? now } : candidate,
    ),
  };
}
