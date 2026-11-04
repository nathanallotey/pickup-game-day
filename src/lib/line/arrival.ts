/**
 * "I'm here" check-in rules. Arrival order sets the playing order (SPEC.md).
 * Pure: the clock is passed in.
 */
import { CHECK_IN_CLOSES_HOURS_AFTER, CHECK_IN_OPENS_MINUTES_BEFORE } from "./constants";

export function checkInWindow(startsAt: Date): { opensAt: Date; closesAt: Date } {
  return {
    opensAt: new Date(startsAt.getTime() - CHECK_IN_OPENS_MINUTES_BEFORE * 60_000),
    closesAt: new Date(startsAt.getTime() + CHECK_IN_CLOSES_HOURS_AFTER * 60 * 60_000),
  };
}

/** Players may tap "I'm here" inside the window. (Admins can mark people present any time.) */
export function canCheckIn(now: Date, startsAt: Date): boolean {
  const { opensAt, closesAt } = checkInWindow(startsAt);
  return now.getTime() >= opensAt.getTime() && now.getTime() < closesAt.getTime();
}

export type ArrivalEntry = {
  id: string;
  /** On the RSVP line (or added as a walk-in). */
  onLine: boolean;
  present: boolean;
  arrivedAt: Date | null;
};

/** Who's here, first to arrive first. Ties (same instant) break by id so every phone agrees. */
export function arrivalOrder(entries: readonly ArrivalEntry[]): string[] {
  return entries
    .filter((entry) => entry.onLine && entry.present && entry.arrivedAt !== null)
    .sort(
      (a, b) =>
        (a.arrivedAt as Date).getTime() - (b.arrivedAt as Date).getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .map((entry) => entry.id);
}

/** Game 1 is the first `rosterSize` to arrive; everyone after them waits, in arrival order. Null until enough are here. */
export function gameOneFromArrivals(
  arrivals: readonly string[],
  rosterSize: number,
): { players: string[]; waiting: string[] } | null {
  if (arrivals.length < rosterSize) return null;
  return { players: arrivals.slice(0, rosterSize), waiting: arrivals.slice(rosterSize) };
}
