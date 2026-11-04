import { describe, expect, it } from "vitest";
import { canSayYes, rsvpClosesAt } from "./cutoff";

describe("RSVP cutoff: 11:59 PM America/Chicago the night before", () => {
  it("Wed Nov 4 2026, 6 PM game → closes Tue Nov 3, 11:59 PM CST", () => {
    const startsAt = new Date("2026-11-05T00:00:00Z"); // 6:00 PM CST Nov 4
    expect(rsvpClosesAt(startsAt).toISOString()).toBe("2026-11-04T05:59:00.000Z");
  });

  it("uses the Houston date, not the UTC date (8 PM game is already the next day in UTC)", () => {
    const startsAt = new Date("2026-11-05T02:00:00Z"); // 8:00 PM CST Nov 4
    expect(rsvpClosesAt(startsAt).toISOString()).toBe("2026-11-04T05:59:00.000Z");
  });

  it("handles the night DST ends (game Mon Nov 2 2026, 7 AM → closes Sun Nov 1, 11:59 PM CST)", () => {
    const startsAt = new Date("2026-11-02T13:00:00Z"); // 7:00 AM CST
    expect(rsvpClosesAt(startsAt).toISOString()).toBe("2026-11-02T05:59:00.000Z");
  });

  it("handles the night DST starts (game Mon Mar 9 2026 → closes Sun Mar 8, 11:59 PM CDT)", () => {
    const startsAt = new Date("2026-03-09T23:00:00Z"); // 6:00 PM CDT
    expect(rsvpClosesAt(startsAt).toISOString()).toBe("2026-03-09T04:59:00.000Z");
  });

  it("rolls back across a month boundary (Dec 1 game → closes Nov 30)", () => {
    const startsAt = new Date("2026-12-02T00:00:00Z"); // 6:00 PM CST Dec 1
    expect(rsvpClosesAt(startsAt).toISOString()).toBe("2026-12-01T05:59:00.000Z");
  });

  it("allows Yes until 11:58:59 PM and blocks it from 11:59 PM on", () => {
    const closesAt = new Date("2026-11-04T05:59:00Z");
    expect(canSayYes(new Date("2026-11-04T05:58:59.999Z"), closesAt)).toBe(true);
    expect(canSayYes(new Date("2026-11-04T05:59:00.000Z"), closesAt)).toBe(false);
    expect(canSayYes(new Date("2026-11-04T18:00:00.000Z"), closesAt)).toBe(false);
  });
});
