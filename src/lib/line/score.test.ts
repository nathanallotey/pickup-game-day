import { describe, expect, it } from "vitest";
import { addPoints, formatScore, scoreLeader, validateScore } from "./score";

describe("keeping score", () => {
  it("accepts whole numbers from 0 to 999", () => {
    expect(validateScore({ scoreA: 0, scoreB: 21 }).ok).toBe(true);
    expect(validateScore({ scoreA: 999, scoreB: 0 }).ok).toBe(true);
  });

  it("rejects negatives, fractions and huge numbers", () => {
    for (const score of [{ scoreA: -1, scoreB: 0 }, { scoreA: 1.5, scoreB: 0 }, { scoreA: 0, scoreB: 1000 }]) {
      expect(validateScore(score)).toEqual({ ok: false, error: "invalid_score" });
    }
  });

  it("adds a basket to one side and never goes below 0", () => {
    expect(addPoints({ scoreA: 10, scoreB: 8 }, "B", 2)).toEqual({ scoreA: 10, scoreB: 10 });
    expect(addPoints({ scoreA: 0, scoreB: 3 }, "A", -1)).toEqual({ scoreA: 0, scoreB: 3 });
    expect(addPoints({ scoreA: 999, scoreB: 0 }, "A", 3)).toEqual({ scoreA: 999, scoreB: 0 });
  });

  it("knows who's ahead, and shows nothing until a score is kept", () => {
    expect(scoreLeader({ scoreA: 21, scoreB: 18 })).toBe("A");
    expect(scoreLeader({ scoreA: 15, scoreB: 21 })).toBe("B");
    expect(scoreLeader({ scoreA: 11, scoreB: 11 })).toBeNull();
    expect(scoreLeader({ scoreA: null, scoreB: null })).toBeNull();
    expect(formatScore({ scoreA: 21, scoreB: 18 })).toBe("21–18");
    expect(formatScore({ scoreA: null, scoreB: null })).toBeNull();
  });
});
