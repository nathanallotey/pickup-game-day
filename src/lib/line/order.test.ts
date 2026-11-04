import { describe, expect, it } from "vitest";
import { lineCountMessage, rankLine, splitLine } from "./order";
import { at, ids, playerId, yesInOrder } from "./test-helpers";
import type { LineEntry } from "./types";

describe("ranking RSVPs", () => {
  it("ranks Yes votes by when they said Yes, not by insertion order", () => {
    const entries: LineEntry[] = [
      { id: "late", hostEntryId: null, response: "yes", lineKey: at(30) },
      { id: "early", hostEntryId: null, response: "yes", lineKey: at(1) },
      { id: "middle", hostEntryId: null, response: "yes", lineKey: at(10) },
    ];
    expect(ids(rankLine(entries))).toEqual(["early", "middle", "late"]);
  });

  it("leaves off people who said No", () => {
    const entries: LineEntry[] = [
      { id: "a", hostEntryId: null, response: "yes", lineKey: at(1) },
      { id: "b", hostEntryId: null, response: "no", lineKey: null },
    ];
    expect(ids(rankLine(entries))).toEqual(["a"]);
  });

  it("puts a guest added at the same moment as their host directly behind the host", () => {
    // "a-guest" would sort before "zed" by id; on a tie, players still come before guests.
    const entries: LineEntry[] = [
      { id: "a-guest", hostEntryId: "zed", response: "yes", lineKey: at(5) },
      { id: "zed", hostEntryId: null, response: "yes", lineKey: at(5) },
      { id: "amy", hostEntryId: null, response: "yes", lineKey: at(6) },
    ];
    expect(ids(rankLine(entries))).toEqual(["zed", "a-guest", "amy"]);
  });

  it("leaves off a guest whose host isn't on the line", () => {
    const entries: LineEntry[] = [
      { id: "host", hostEntryId: null, response: "no", lineKey: null },
      { id: "guest", hostEntryId: "host", response: "yes", lineKey: at(2) },
    ];
    expect(rankLine(entries)).toEqual([]);
  });

  it("is deterministic when two players say Yes in the same millisecond", () => {
    const entries: LineEntry[] = [
      { id: "b", hostEntryId: null, response: "yes", lineKey: at(1) },
      { id: "a", hostEntryId: null, response: "yes", lineKey: at(1) },
    ];
    expect(ids(rankLine(entries))).toEqual(["a", "b"]);
  });
});

describe("splitting the line into the first 10 and the waiting list", () => {
  it("with 7: all in, not confirmed, needs 3", () => {
    const split = splitLine(yesInOrder(7));
    expect(split.inLine).toHaveLength(7);
    expect(split.waiting).toEqual([]);
    expect(split.isConfirmed).toBe(false);
    expect(split.needed).toBe(3);
    expect(lineCountMessage(split)).toBe("7 of 10. Need 3 more to confirm.");
  });

  it("with exactly 10: all in, confirmed, nobody waiting", () => {
    const split = splitLine(yesInOrder(10));
    expect(ids(split.inLine)).toEqual(Array.from({ length: 10 }, (_, i) => playerId(i + 1)));
    expect(split.waiting).toEqual([]);
    expect(split.isConfirmed).toBe(true);
    expect(split.needed).toBe(0);
    expect(lineCountMessage(split)).toBe("Confirmed. 10 of 10.");
  });

  it("with 13: first 10 in, 11–13 waiting in order", () => {
    const split = splitLine(yesInOrder(13));
    expect(ids(split.inLine)).toEqual(Array.from({ length: 10 }, (_, i) => playerId(i + 1)));
    expect(ids(split.waiting)).toEqual(["p11", "p12", "p13"]);
    expect(lineCountMessage(split)).toBe("Confirmed. 10 in, 3 waiting.");
  });

  it("with nobody: 0 of 10", () => {
    const split = splitLine([]);
    expect(split.count).toBe(0);
    expect(lineCountMessage(split)).toBe("0 of 10. Need 10 more to confirm.");
  });

  it("respects a different roster size (8 for 4 on 4)", () => {
    const split = splitLine(yesInOrder(9), 8);
    expect(split.inLine).toHaveLength(8);
    expect(ids(split.waiting)).toEqual(["p09"]);
    expect(split.isConfirmed).toBe(true);
  });
});
