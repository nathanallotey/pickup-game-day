import { RSVP_CLOSES_MINUTES_BEFORE } from "./constants";

/** RSVPs close 30 minutes before the start time, so same-day RSVPs are allowed. */
export function rsvpClosesAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() - RSVP_CLOSES_MINUTES_BEFORE * 60_000);
}

/** New Yes votes (and new +1s) are allowed strictly before the cutoff. Saying No is always allowed. */
export function canSayYes(now: Date, closesAt: Date): boolean {
  return now.getTime() < closesAt.getTime();
}
