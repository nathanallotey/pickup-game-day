import { TZDate } from "@date-fns/tz";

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
