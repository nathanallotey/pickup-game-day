import { describe, expect, it } from "vitest";
import { teamChanges, validateTeams } from "./team-edit";

const here = new Set(["a1", "a2", "a3", "a4", "a5", "b1", "b2", "b3", "b4", "b5", "w1", "w2"]);
const five = (prefix: string) => [1, 2, 3, 4, 5].map((n) => `${prefix}${n}`);

describe("validating admin-set teams", () => {
  it("accepts two teams of players who are here", () => {
    expect(validateTeams({ teamA: five("a"), teamB: five("b"), here })).toEqual({
      ok: true,
      value: { teamA: five("a"), teamB: five("b") },
    });
  });

  it("allows uneven teams (final sorting happens on the court)", () => {
    expect(validateTeams({ teamA: five("a"), teamB: ["b1", "b2", "b3", "b4"], here }).ok).toBe(true);
  });

  it("swapping someone waiting onto a team is fine", () => {
    expect(validateTeams({ teamA: ["w1", "a2", "a3", "a4", "a5"], teamB: five("b"), here }).ok).toBe(true);
  });

  it("rejects an empty side", () => {
    expect(validateTeams({ teamA: [], teamB: five("b"), here })).toEqual({ ok: false, error: "empty_team" });
  });

  it("rejects more than 5 a side", () => {
    expect(validateTeams({ teamA: [...five("a"), "w1"], teamB: five("b"), here })).toEqual({ ok: false, error: "team_too_big" });
  });

  it("rejects 5 a side when the game is 4 on 4", () => {
    expect(validateTeams({ teamA: five("a"), teamB: five("b"), here, maxPerTeam: 4 })).toEqual({ ok: false, error: "team_too_big" });
  });

  it("rejects someone on both teams, or listed twice", () => {
    expect(validateTeams({ teamA: five("a"), teamB: ["a1", "b2"], here })).toEqual({ ok: false, error: "duplicate_player" });
    expect(validateTeams({ teamA: ["a1", "a1"], teamB: ["b1"], here })).toEqual({ ok: false, error: "duplicate_player" });
  });

  it("rejects anyone who isn't here", () => {
    expect(validateTeams({ teamA: ["a1", "stranger"], teamB: ["b1"], here })).toEqual({ ok: false, error: "not_here" });
  });
});

describe("what changes on court", () => {
  it("swapping a waiting player in: they join, the one they replace comes off", () => {
    const onCourt = [...five("a"), ...five("b")];
    expect(teamChanges(onCourt, { teamA: ["w1", "a2", "a3", "a4", "a5"], teamB: five("b") })).toEqual({
      joined: ["w1"],
      benched: ["a1"],
    });
  });

  it("moving players between teams changes nobody's court status", () => {
    const onCourt = [...five("a"), ...five("b")];
    expect(teamChanges(onCourt, { teamA: ["b1", "a2", "a3", "a4", "a5"], teamB: ["a1", "b2", "b3", "b4", "b5"] })).toEqual({
      joined: [],
      benched: [],
    });
  });

  it("before game 1 (nobody on court yet) everyone chosen joins", () => {
    expect(teamChanges([], { teamA: ["a1"], teamB: ["b1"] })).toEqual({ joined: ["a1", "b1"], benched: [] });
  });
});
