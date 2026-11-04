import { describe, expect, it } from "vitest";
import { seededRng } from "./random";
import {
  fillMissingHeights,
  heightsRequired,
  makeFirstTeams,
  shouldBalanceByHeight,
  snakeTeam,
  type TeamPlayer,
} from "./teams";
import { expectSameMembers } from "./test-helpers";

/** Players h80, h79, … with those heights in inches. */
const byHeight = (...heights: number[]): TeamPlayer[] => heights.map((h) => ({ id: `h${h}`, heightIn: h }));
const noHeight = (...names: string[]): TeamPlayer[] => names.map((id) => ({ id, heightIn: null }));
const sum = (players: TeamPlayer[], team: string[]) =>
  team.reduce((total, id) => total + (players.find((p) => p.id === id)?.heightIn ?? 0), 0);

describe("deciding height-balanced vs random", () => {
  it("needs 7 of 10 (and 6 of 8 for 4 on 4)", () => {
    expect(heightsRequired(10)).toBe(7);
    expect(heightsRequired(8)).toBe(6);
  });

  it("7 of 10 with a height → balance by height", () => {
    const players = [...byHeight(80, 78, 76, 74, 72, 70, 68), ...noHeight("a", "b", "c")];
    expect(shouldBalanceByHeight(players)).toBe(true);
    expect(makeFirstTeams(players, seededRng(1)).mode).toBe("height");
  });

  it("6 of 10 with a height → random", () => {
    const players = [...byHeight(80, 78, 76, 74, 72, 70), ...noHeight("a", "b", "c", "d")];
    expect(shouldBalanceByHeight(players)).toBe(false);
    expect(makeFirstTeams(players, seededRng(1)).mode).toBe("random");
  });
});

describe("height-balanced snake draft", () => {
  it("picks in the order A, B, B, A, A, B, B, A, A, B", () => {
    expect(Array.from({ length: 10 }, (_, i) => snakeTeam(i)).join("")).toBe("ABBAABBAAB");
  });

  it("sorts tallest to shortest and snakes them onto teams", () => {
    const players = byHeight(71, 80, 74, 77, 72, 79, 75, 76, 73, 78); // shuffled input
    const teams = makeFirstTeams(players, seededRng(1));
    expect(teams.teamA).toEqual(["h80", "h77", "h76", "h73", "h72"]);
    expect(teams.teamB).toEqual(["h79", "h78", "h75", "h74", "h71"]);
    expect(Math.abs(sum(players, teams.teamA) - sum(players, teams.teamB))).toBeLessThanOrEqual(1);
  });

  it("counts a missing height as the group's average", () => {
    const players = [...byHeight(80, 79, 78, 77, 76, 75, 74, 73), ...noHeight("x", "y")];
    const filled = fillMissingHeights(players);
    expect(filled.find((p) => p.id === "x")?.heightIn).toBe(76.5);
    expect(filled.find((p) => p.id === "h80")?.heightIn).toBe(80);

    const teams = makeFirstTeams(players, seededRng(3));
    expect(teams.mode).toBe("height");
    // x and y (76.5) are picks 5 and 6 → one on each team.
    expect(teams.teamA.filter((id) => id === "x" || id === "y")).toHaveLength(1);
    expect(teams.teamB.filter((id) => id === "x" || id === "y")).toHaveLength(1);
  });

  it("works for 4 on 4 (8 players)", () => {
    const teams = makeFirstTeams(byHeight(80, 79, 78, 77, 76, 75, 74, 73), seededRng(1));
    expect(teams.teamA).toEqual(["h80", "h77", "h76", "h73"]);
    expect(teams.teamB).toEqual(["h79", "h78", "h75", "h74"]);
  });
});

describe("random teams", () => {
  const players = noHeight("a", "b", "c", "d", "e", "f", "g", "h", "i", "j");

  it("splits everyone into two teams of 5 with nobody left out or doubled", () => {
    const teams = makeFirstTeams(players, seededRng(42));
    expect(teams.teamA).toHaveLength(5);
    expect(teams.teamB).toHaveLength(5);
    expectSameMembers([...teams.teamA, ...teams.teamB], players.map((p) => p.id));
  });

  it("is reproducible with the same seed and varies across seeds", () => {
    expect(makeFirstTeams(players, seededRng(7))).toEqual(makeFirstTeams(players, seededRng(7)));
    const distinct = new Set(
      Array.from({ length: 10 }, (_, seed) => makeFirstTeams(players, seededRng(seed)).teamA.sort().join()),
    );
    expect(distinct.size).toBeGreaterThan(1);
  });

  it("refuses an odd number of players", () => {
    expect(() => makeFirstTeams(players.slice(0, 9), seededRng(1))).toThrow(/even number/);
  });
});
