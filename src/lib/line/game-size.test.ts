import { describe, expect, it } from "vitest";
import { canOfferFourOnFour, nextTeamSize } from "./game-size";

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
