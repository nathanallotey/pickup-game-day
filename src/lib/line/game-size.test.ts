import { describe, expect, it } from "vitest";
import { canOfferFourOnFour, gameTypeLabel, isGameTeamSize, nextTeamSize, reducedTeamSize, sizeRulesFor } from "./game-size";

describe("5 on 5 or 4 on 4", () => {
  it("10 or more here: always 5 on 5, even if 4 on 4 was allowed", () => {
    expect(nextTeamSize(10, false)).toBe(5);
    expect(nextTeamSize(14, true)).toBe(5);
  });

  it("8 or 9 here: 4 on 4 only if an admin chose it", () => {
    expect(nextTeamSize(9, false)).toBeNull();
    expect(nextTeamSize(9, true)).toBe(4);
    expect(nextTeamSize(8, true)).toBe(4);
  });

  it("fewer than 8 here: not enough to play", () => {
    expect(nextTeamSize(7, true)).toBeNull();
  });

  it("offers 4 on 4 only with 8 or 9 here", () => {
    expect([7, 8, 9, 10].map((n) => canOfferFourOnFour(n))).toEqual([false, true, true, false]);
  });
});

describe("game types: 3 on 3, 4 on 4, 5 on 5", () => {
  it("each needs 2 × team size to confirm (6, 8, 10)", () => {
    expect([3, 4, 5].map((size) => sizeRulesFor(size).rosterSize)).toEqual([6, 8, 10]);
  });

  it("defaults to 5 on 5", () => {
    expect(sizeRulesFor()).toEqual({ rosterSize: 10, reducedRosterMin: 8 });
  });

  it("4 on 4 game day: 8 here plays 4 on 4; with 6 or 7 an admin may run 3 on 3", () => {
    const rules = sizeRulesFor(4);
    expect(nextTeamSize(8, false, rules)).toBe(4);
    expect(nextTeamSize(7, false, rules)).toBeNull();
    expect(nextTeamSize(7, true, rules)).toBe(3);
    expect(nextTeamSize(6, true, rules)).toBe(3);
    expect(nextTeamSize(5, true, rules)).toBeNull();
    expect([5, 6, 7, 8].map((n) => canOfferFourOnFour(n, rules))).toEqual([false, true, true, false]);
    expect(reducedTeamSize(rules)).toBe(3);
  });

  it("3 on 3 game day: needs 6 here; there's no smaller game", () => {
    const rules = sizeRulesFor(3);
    expect(nextTeamSize(6, false, rules)).toBe(3);
    expect(nextTeamSize(5, true, rules)).toBeNull();
    expect([4, 5, 6].map((n) => canOfferFourOnFour(n, rules))).toEqual([false, false, false]);
    expect(reducedTeamSize(rules)).toBeNull();
  });

  it("only 3, 4 and 5 are game types", () => {
    expect([2, 3, 4, 5, 6].map(isGameTeamSize)).toEqual([false, true, true, true, false]);
    expect(gameTypeLabel(4)).toBe("4 on 4");
  });
});
