import { appZoneDateTime, toAppZone } from "../time";
import { RSVP_CUTOFF_HOUR, RSVP_CUTOFF_MINUTE } from "./constants";

/** 11:59 PM Houston time on the day before the game's Houston date. */
export function rsvpClosesAt(startsAt: Date): Date {
  const local = toAppZone(startsAt);
  return appZoneDateTime(
    local.getFullYear(),
    local.getMonth(),
    local.getDate() - 1,
    RSVP_CUTOFF_HOUR,
    RSVP_CUTOFF_MINUTE,
  );
}

/** New Yes votes (and new +1s) are allowed strictly before the cutoff. Saying No is always allowed. */
export function canSayYes(now: Date, closesAt: Date): boolean {
  return now.getTime() < closesAt.getTime();
}
