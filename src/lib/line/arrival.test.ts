import { describe, expect, it } from "vitest";
import { arrivalOrder, canCheckIn, checkInWindow, gameOneFromArrivals, type ArrivalEntry } from "./arrival";

const startsAt = new Date("2026-11-05T00:30:00Z"); // 6:30 PM Houston
const minutes = (n: number) => new Date(startsAt.getTime() + n * 60_000);

describe("check-in window", () => {
  it("opens 2 hours before tip-off and closes 12 hours after", () => {
    expect(checkInWindow(startsAt)).toEqual({ opensAt: minutes(-120), closesAt: minutes(12 * 60) });
  });

  it("allows I'm here inside the window only", () => {
    expect(canCheckIn(minutes(-121), startsAt)).toBe(false);
    expect(canCheckIn(minutes(-120), startsAt)).toBe(true);
    expect(canCheckIn(minutes(30), startsAt)).toBe(true);
    expect(canCheckIn(minutes(12 * 60), startsAt)).toBe(false);
  });
});

describe("arrival order", () => {
  const entry = (id: string, arrivedMinute: number | null, extra: Partial<ArrivalEntry> = {}): ArrivalEntry => ({
    id,
    onLine: true,
    present: arrivedMinute !== null,
    arrivedAt: arrivedMinute === null ? null : minutes(arrivedMinute),
    ...extra,
  });

  it("is first to arrive first, regardless of RSVP order", () => {
    expect(arrivalOrder([entry("rsvp1", 10), entry("rsvp2", -30), entry("rsvp3", 5)])).toEqual(["rsvp2", "rsvp3", "rsvp1"]);
  });

  it("leaves out people not here yet, no-shows, and anyone who dropped", () => {
    expect(
      arrivalOrder([
        entry("here", 1),
        entry("notYet", null),
        entry("noShow", 2, { present: false }),
        entry("dropped", 3, { onLine: false }),
      ]),
    ).toEqual(["here"]);
  });

  it("is deterministic for arrivals at the same instant", () => {
    expect(arrivalOrder([entry("b", 1), entry("a", 1)])).toEqual(["a", "b"]);
  });
});

describe("game 1 from arrivals", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `a${i + 1}`);

  it("waits until 10 are here", () => {
    expect(gameOneFromArrivals(ids(9), 10)).toBeNull();
  });

  it("first 10 to arrive play; the rest wait in arrival order", () => {
    expect(gameOneFromArrivals(ids(13), 10)).toEqual({ players: ids(10), waiting: ["a11", "a12", "a13"] });
  });

  it("exactly 10: nobody waiting", () => {
    expect(gameOneFromArrivals(ids(10), 10)).toEqual({ players: ids(10), waiting: [] });
  });
});
