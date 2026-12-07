import { describe, expect, it } from "vitest";
import { canSayYes, rsvpClosesAt } from "./cutoff";

describe("RSVP cutoff: 30 minutes before the start time", () => {
  it("6:00 PM game → RSVPs close 5:30 PM the same day", () => {
    const startsAt = new Date("2026-11-05T00:00:00Z"); // 6:00 PM CST Nov 4
    expect(rsvpClosesAt(startsAt).toISOString()).toBe("2026-11-04T23:30:00.000Z"); // 5:30 PM CST Nov 4
  });

  it("a 12:15 AM game closes at 11:45 PM the night before", () => {
    const startsAt = new Date("2026-11-05T06:15:00Z"); // 12:15 AM CST Nov 5
    expect(rsvpClosesAt(startsAt).toISOString()).toBe("2026-11-05T05:45:00.000Z");
  });

  it("is exactly 30 minutes across the night DST ends (1:15 AM CST game)", () => {
    const startsAt = new Date("2026-11-01T07:15:00Z"); // 1:15 AM CST, after the clocks fall back
    expect(startsAt.getTime() - rsvpClosesAt(startsAt).getTime()).toBe(30 * 60_000);
  });

  it("allows same-day Yes until 29:59 before tip-off, then blocks it", () => {
    const startsAt = new Date("2026-11-05T00:00:00Z");
    const closesAt = rsvpClosesAt(startsAt);
    expect(canSayYes(new Date("2026-11-04T15:00:00Z"), closesAt)).toBe(true); // that morning
    expect(canSayYes(new Date("2026-11-04T23:29:59.999Z"), closesAt)).toBe(true);
    expect(canSayYes(new Date("2026-11-04T23:30:00.000Z"), closesAt)).toBe(false);
    expect(canSayYes(new Date("2026-11-04T23:45:00.000Z"), closesAt)).toBe(false);
  });
});
