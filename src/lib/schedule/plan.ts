/**
 * Pure scheduling rules for creating game days. Dates are Houston calendar
 * dates as "YYYY-MM-DD" strings; nothing here reads the clock.
 */
import { appZoneDateTime, toAppZone } from "@/lib/time";

export const MAX_WEEKS = 52;
export const MAX_GAME_DAYS_PER_BATCH = 100;

/** ISO weekdays: 1 = Monday … 7 = Sunday. */
export const WEEKDAYS = [
  { iso: 1, short: "Mon" },
  { iso: 2, short: "Tue" },
  { iso: 3, short: "Wed" },
  { iso: 4, short: "Thu" },
  { iso: 5, short: "Fri" },
  { iso: 6, short: "Sat" },
  { iso: 7, short: "Sun" },
] as const;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parts(localDate: string): { y: number; m: number; d: number } {
  const match = DATE_RE.exec(localDate);
  if (!match) throw new Error(`Not a YYYY-MM-DD date: ${localDate}`);
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    throw new Error(`Not a real date: ${localDate}`);
  }
  return { y, m, d };
}

export function isValidLocalDate(localDate: string): boolean {
  try {
    parts(localDate);
    return true;
  } catch {
    return false;
  }
}

export function isValidTime(time: string): boolean {
  return TIME_RE.test(time);
}

/** Calendar math only (no time zone involved): add `days` to a YYYY-MM-DD date. */
export function addDays(localDate: string, days: number): string {
  const { y, m, d } = parts(localDate);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 1 = Monday … 7 = Sunday. */
export function isoWeekday(localDate: string): number {
  const { y, m, d } = parts(localDate);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return day === 0 ? 7 : day;
}

/** Today's date in Houston. */
export function houstonToday(now: Date): string {
  const local = toAppZone(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`;
}

/**
 * Which dates to create.
 * - One-off: just `startDate`.
 * - Recurring: every selected weekday in the `weeks` × 7 days starting on
 *   `startDate` (so 2 weeks of Mon + Wed from a Wednesday = Wed, Mon, Wed, Mon).
 */
export function planDates({
  startDate,
  recurring,
}: {
  startDate: string;
  recurring: { weekdays: readonly number[]; weeks: number } | null;
}): string[] {
  parts(startDate);
  if (!recurring) return [startDate];

  const weekdays = new Set(recurring.weekdays);
  const dates: string[] = [];
  for (let offset = 0; offset < recurring.weeks * 7; offset++) {
    const date = addDays(startDate, offset);
    if (weekdays.has(isoWeekday(date))) dates.push(date);
  }
  return dates;
}

/**
 * `20261104-MDYMCA`. The first game day at a location on a date keeps the
 * plain code; later ones get `-02`, `-03` (an `-01` link resolves to the first).
 */
export function gameDayCode(localDate: string, locationCode: string, seq: number): string {
  const { y, m, d } = parts(localDate);
  const base = `${y}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}-${locationCode.toUpperCase()}`;
  return seq <= 1 ? base : `${base}-${String(seq).padStart(2, "0")}`;
}

/** The instant a game starts, from a Houston date and "HH:mm". */
export function startsAtFor(localDate: string, time: string): Date {
  const { y, m, d } = parts(localDate);
  const match = TIME_RE.exec(time);
  if (!match) throw new Error(`Not an HH:mm time: ${time}`);
  return appZoneDateTime(y, m - 1, d, Number(match[1]), Number(match[2]));
}
