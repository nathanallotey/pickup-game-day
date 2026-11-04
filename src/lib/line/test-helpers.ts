import { expect } from "vitest";
import { sayYes } from "./rsvp";
import type { LineEntry, Result } from "./types";

const T0 = Date.parse("2026-11-02T20:00:00Z");

/** A moment `minute` minutes after a fixed start, well before the cutoff below. */
export const at = (minute: number): Date => new Date(T0 + minute * 60_000);

/** Cutoff used by tests that aren't about the cutoff. */
export const OPEN_UNTIL = new Date("2026-11-04T05:59:00Z");

export function unwrap<T, E extends string>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(`Expected ok, got error: ${result.error}`);
  return result.value;
}

export const playerId = (n: number): string => `p${String(n).padStart(2, "0")}`;

/** Players p01…pNN say Yes one minute apart, in that order. */
export function yesInOrder(count: number, startMinute = 0): LineEntry[] {
  let entries: LineEntry[] = [];
  for (let n = 1; n <= count; n++) {
    entries = unwrap(
      sayYes(entries, { entryId: playerId(n), now: at(startMinute + n), rsvpClosesAt: OPEN_UNTIL }),
    );
  }
  return entries;
}

export const ids = (entries: readonly { id: string }[]): string[] => entries.map((e) => e.id);

export function expectSameMembers<T>(actual: readonly T[], expected: readonly T[]): void {
  expect([...actual].sort()).toEqual([...expected].sort());
}
