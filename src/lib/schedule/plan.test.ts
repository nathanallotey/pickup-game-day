import { describe, expect, it } from "vitest";
import { rsvpClosesAt } from "@/lib/line/cutoff";
import { addDays, gameDayCode, houstonToday, isoWeekday, isValidLocalDate, planDates, startsAtFor } from "./plan";

describe("game day codes", () => {
  it("formats YYYYMMDD-LOCATIONCODE", () => {
    expect(gameDayCode("2026-11-04", "MDYMCA", 1)).toBe("20261104-MDYMCA");
  });

  it("uppercases the location code", () => {
    expect(gameDayCode("2026-11-04", "mdymca", 1)).toBe("20261104-MDYMCA");
  });

  it("numbers extra games at the same place and date -02, -03", () => {
    expect(gameDayCode("2026-11-03", "MDYMCA", 2)).toBe("20261103-MDYMCA-02");
    expect(gameDayCode("2026-11-03", "MDYMCA", 3)).toBe("20261103-MDYMCA-03");
  });
});

describe("calendar helpers", () => {
  it("knows the weekday (1 = Mon … 7 = Sun)", () => {
    expect(isoWeekday("2026-11-02")).toBe(1); // Monday
    expect(isoWeekday("2026-11-04")).toBe(3); // Wednesday
    expect(isoWeekday("2026-11-08")).toBe(7); // Sunday
  });

  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("rejects impossible dates", () => {
    expect(isValidLocalDate("2026-02-30")).toBe(false);
    expect(isValidLocalDate("2026-11-4")).toBe(false);
    expect(isValidLocalDate("2026-11-04")).toBe(true);
  });

  it("gives today's date in Houston, not UTC", () => {
    // 10:30 PM Nov 3 in Houston is already Nov 4 in UTC.
    expect(houstonToday(new Date("2026-11-04T04:30:00Z"))).toBe("2026-11-03");
  });
});

describe("planning dates", () => {
  it("one-off: just the start date", () => {
    expect(planDates({ startDate: "2026-11-04", recurring: null })).toEqual(["2026-11-04"]);
  });

  it("recurring Mon + Wed for 2 weeks starting Wed Nov 4", () => {
    expect(planDates({ startDate: "2026-11-04", recurring: { weekdays: [1, 3], weeks: 2 } })).toEqual([
      "2026-11-04",
      "2026-11-09",
      "2026-11-11",
      "2026-11-16",
    ]);
  });

  it("supports any weekday, including Thursday and the weekend", () => {
    expect(planDates({ startDate: "2026-11-02", recurring: { weekdays: [4, 6, 7], weeks: 1 } })).toEqual([
      "2026-11-05",
      "2026-11-07",
      "2026-11-08",
    ]);
  });

  it("skips the start date if its weekday isn't picked", () => {
    expect(planDates({ startDate: "2026-11-04", recurring: { weekdays: [5], weeks: 1 } })).toEqual(["2026-11-06"]);
  });

  it("4 weeks of Mon, Tue, Wed, Fri = 16 game days", () => {
    expect(planDates({ startDate: "2026-11-02", recurring: { weekdays: [1, 2, 3, 5], weeks: 4 } })).toHaveLength(16);
  });
});

describe("start time", () => {
  it("is Houston wall-clock time, across the DST change", () => {
    expect(startsAtFor("2026-10-30", "18:30").toISOString()).toBe("2026-10-30T23:30:00.000Z"); // CDT
    expect(startsAtFor("2026-11-04", "18:30").toISOString()).toBe("2026-11-05T00:30:00.000Z"); // CST
  });

  it("RSVPs close 30 minutes before the start time (7:00 AM game → 6:30 AM same day)", () => {
    expect(rsvpClosesAt(startsAtFor("2026-11-04", "07:00")).toISOString()).toBe("2026-11-04T12:30:00.000Z");
  });
});
