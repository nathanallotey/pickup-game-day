import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

/** Every date the app shows or derives is in Houston time. */
export const APP_TIME_ZONE = "America/Chicago";

/** View an instant as Houston wall-clock time (getFullYear/getMonth/getDate/getHours are local). */
export function toAppZone(instant: Date): TZDate {
  return new TZDate(instant, APP_TIME_ZONE);
}

/**
 * The instant for a Houston wall-clock time. Month is 0-based like `Date`.
 * Out-of-range parts roll over (day 0 = last day of the previous month), DST-safe.
 */
export function appZoneDateTime(
  year: number,
  monthIndex: number,
  day: number,
  hours = 0,
  minutes = 0,
  seconds = 0,
  ms = 0,
): Date {
  return new Date(
    new TZDate(year, monthIndex, day, hours, minutes, seconds, ms, APP_TIME_ZONE).getTime(),
  );
}

/** "Wednesday, Nov 4" in Houston time. Same output on server and client (no hydration mismatch). */
export function formatGameDate(iso: string): string {
  return format(toAppZone(new Date(iso)), "EEEE, MMM d");
}

/** "6:30 PM" in Houston time. */
export function formatGameTime(iso: string): string {
  return format(toAppZone(new Date(iso)), "h:mm a");
}

/** "Tue 11:59 PM" in Houston time. */
export function formatShortDayTime(iso: string): string {
  return format(toAppZone(new Date(iso)), "EEE h:mm a");
}
