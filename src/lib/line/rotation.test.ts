import { describe, expect, it } from "vitest";
import { seededRng } from "./random";
import { rotate } from "./rotation";
import { expectSameMembers } from "./test-helpers";

const winners = ["w1", "w2", "w3", "w4", "w5"];
const losers = ["l1", "l2", "l3", "l4", "l5"];
const queueOf = (n: number) => Array.from({ length: n }, (_, i) => `q${i + 1}`);

describe("winner stays rotation", () => {
  it("winners stay on", () => {
    const result = rotate({ winners, losers, queue: queueOf(7), teamSize: 5, rng: seededRng(1) });
    expect(result.stayOn).toEqual(winners);
  });

  it("7 waiting: the next 5 play the winners; all losers go to the end", () => {
    const result = rotate({ winners, losers, queue: queueOf(7), teamSize: 5, rng: seededRng(1) });
    expect(result.challengers).toEqual(["q1", "q2", "q3", "q4", "q5"]);
    expect(result.pulledBackLosers).toEqual([]);
    expectSameMembers(result.losersToBack, losers);
    expect(result.queueAfter).toEqual(["q6", "q7", ...result.losersToBack]);
  });

  it("exactly 5 waiting: all 5 play; the line is just the losers after", () => {
    const result = rotate({ winners, losers, queue: queueOf(5), teamSize: 5, rng: seededRng(1) });
    expect(result.challengers).toEqual(queueOf(5));
    expect(result.queueAfter).toEqual(result.losersToBack);
    expectSameMembers(result.losersToBack, losers);
  });

  it("3 waiting: all 3 go in, 2 random losers fill the team, the other 3 losers go to the end", () => {
    const result = rotate({ winners, losers, queue: queueOf(3), teamSize: 5, rng: seededRng(1) });
    expect(result.challengers.slice(0, 3)).toEqual(["q1", "q2", "q3"]);
    expect(result.challengers).toHaveLength(5);
    expect(result.pulledBackLosers).toHaveLength(2);
    expect(result.challengers.slice(3)).toEqual(result.pulledBackLosers);
    expect(result.losersToBack).toHaveLength(3);
    expectSameMembers([...result.pulledBackLosers, ...result.losersToBack], losers);
    expect(result.queueAfter).toEqual(result.losersToBack);
  });

  it("nobody waiting: the losers all play again; the line stays empty", () => {
    const result = rotate({ winners, losers, queue: [], teamSize: 5, rng: seededRng(1) });
    expectSameMembers(result.challengers, losers);
    expectSameMembers(result.pulledBackLosers, losers);
    expect(result.losersToBack).toEqual([]);
    expect(result.queueAfter).toEqual([]);
  });

  it("picks which losers come back, and the order losers rejoin, at random", () => {
    const pulled = new Set<string>();
    const orders = new Set<string>();
    for (let seed = 0; seed < 20; seed++) {
      const result = rotate({ winners, losers, queue: queueOf(3), teamSize: 5, rng: seededRng(seed) });
      pulled.add([...result.pulledBackLosers].sort().join());
      orders.add(result.losersToBack.join());
    }
    expect(pulled.size).toBeGreaterThan(1);
    expect(orders.size).toBeGreaterThan(1);
  });

  it("is reproducible with the same seed", () => {
    const input = { winners, losers, queue: queueOf(2), teamSize: 5 };
    expect(rotate({ ...input, rng: seededRng(9) })).toEqual(rotate({ ...input, rng: seededRng(9) }));
  });

  it("never puts anyone in two places", () => {
    const result = rotate({ winners, losers, queue: queueOf(3), teamSize: 5, rng: seededRng(4) });
    const everyone = [...result.stayOn, ...result.challengers, ...result.queueAfter];
    expect(new Set(everyone).size).toBe(everyone.length);
    expectSameMembers(everyone, [...winners, ...losers, ...queueOf(3)]);
  });

  it("4 on 4 with 2 waiting: 2 go in, 2 random losers fill, 2 losers to the end", () => {
    const result = rotate({
      winners: winners.slice(0, 4),
      losers: losers.slice(0, 4),
      queue: queueOf(2),
      teamSize: 4,
      rng: seededRng(1),
    });
    expect(result.challengers.slice(0, 2)).toEqual(["q1", "q2"]);
    expect(result.challengers).toHaveLength(4);
    expect(result.losersToBack).toHaveLength(2);
  });
});
