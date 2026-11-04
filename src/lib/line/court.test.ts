import { describe, expect, it } from "vitest";
import { courtQueue, planNextGame, tentativeTeams, type CourtEntry } from "./court";
import { seededRng } from "./random";
import { expectSameMembers } from "./test-helpers";

const base = Date.parse("2026-11-04T23:00:00Z");
const at = (minute: number) => new Date(base + minute * 60_000);
const ten = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, heightIn: 70 + i }));

describe("tentative game 1 teams", () => {
  it("are the same on every phone for the same game day and players", () => {
    const shuffledInput = [...ten].reverse();
    expect(tentativeTeams("gd1", ten)).toEqual(tentativeTeams("gd1", shuffledInput));
  });

  it("use the height snake draft when enough heights are known", () => {
    const teams = tentativeTeams("gd1", ten);
    expect(teams.mode).toBe("height");
    expect(teams.teamA).toEqual(["p10", "p7", "p6", "p3", "p2"]);
    expect(teams.teamB).toEqual(["p9", "p8", "p5", "p4", "p1"]);
  });

  it("are random but stable when heights are missing", () => {
    const noHeights = ten.map((p) => ({ ...p, heightIn: null }));
    const teams = tentativeTeams("gd1", noHeights);
    expect(teams.mode).toBe("random");
    expect(tentativeTeams("gd1", noHeights)).toEqual(teams);
    expectSameMembers([...teams.teamA, ...teams.teamB], ten.map((p) => p.id));
  });

  it("can differ between game days", () => {
    const noHeights = ten.map((p) => ({ ...p, heightIn: null }));
    const draws = new Set(["gd1", "gd2", "gd3", "gd4", "gd5"].map((id) => tentativeTeams(id, noHeights).teamA.sort().join()));
    expect(draws.size).toBeGreaterThan(1);
  });
});

describe("court queue order", () => {
  const entry = (id: string, extra: Partial<CourtEntry> = {}): CourtEntry => ({
    id,
    onLine: true,
    present: true,
    courtState: "waiting",
    queueKey: null,
    queueTiebreak: 0,
    lineKey: at(Number(id.slice(1))),
    ...extra,
  });

  it("before anyone has lost: RSVP order", () => {
    expect(courtQueue([entry("p13"), entry("p11"), entry("p12")])).toEqual(["p11", "p12", "p13"]);
  });

  it("losers sent back go behind everyone already waiting, in their random tiebreak order", () => {
    const entries = [
      entry("p11"),
      entry("l1", { queueKey: at(500), queueTiebreak: 2 }),
      entry("l2", { queueKey: at(500), queueTiebreak: 0 }),
      entry("l3", { queueKey: at(500), queueTiebreak: 1 }),
    ];
    expect(courtQueue(entries)).toEqual(["p11", "l2", "l3", "l1"]);
  });

  it("leaves out players on court and anyone who dropped", () => {
    expect(courtQueue([entry("p11", { courtState: "on_court" }), entry("p12", { onLine: false }), entry("p13")])).toEqual(["p13"]);
  });

  it("leaves out anyone not here (not checked in, or a no-show)", () => {
    expect(courtQueue([entry("p11", { present: false }), entry("p12")])).toEqual(["p12"]);
  });

  it("is arrival order: queue_key is the arrival time", () => {
    expect(
      courtQueue([entry("rsvp1", { queueKey: at(30) }), entry("rsvp2", { queueKey: at(10) }), entry("walkIn", { queueKey: at(20) })]),
    ).toEqual(["rsvp2", "walkIn", "rsvp1"]);
  });
});

describe("planning the next game", () => {
  const winners = ["w1", "w2", "w3", "w4", "w5"];
  const losers = ["l1", "l2", "l3", "l4", "l5"];

  it("uses the Phase 3 rotation: next 5 play the winners", () => {
    const plan = planNextGame({ winners, losers, queue: ["q1", "q2", "q3", "q4", "q5", "q6"], teamSize: 5, rng: seededRng(1) });
    expect(plan.stayOn).toEqual(winners);
    expect(plan.challengers).toEqual(["q1", "q2", "q3", "q4", "q5"]);
    expect(plan.queueAfter[0]).toBe("q6");
    expectSameMembers(plan.losersToBack, losers);
  });

  it("3 waiting: 2 random losers fill in", () => {
    const plan = planNextGame({ winners, losers, queue: ["q1", "q2", "q3"], teamSize: 5, rng: seededRng(1) });
    expect(plan.challengers.slice(0, 3)).toEqual(["q1", "q2", "q3"]);
    expect(plan.pulledBackLosers).toHaveLength(2);
    expect(plan.losersToBack).toHaveLength(3);
  });

  it("nobody waiting: the losers run it back", () => {
    const plan = planNextGame({ winners, losers, queue: [], teamSize: 5, rng: seededRng(1) });
    expectSameMembers(plan.challengers, losers);
    expect(plan.queueAfter).toEqual([]);
  });

  it("a winner who left is replaced from the front of the line first", () => {
    const plan = planNextGame({ winners: winners.slice(0, 4), losers, queue: ["q1", "q2", "q3"], teamSize: 5, rng: seededRng(1) });
    expect(plan.winnersTopUp).toEqual(["q1"]);
    expect(plan.stayOn).toEqual([...winners.slice(0, 4), "q1"]);
    expect(plan.challengers.slice(0, 2)).toEqual(["q2", "q3"]);
    expect(plan.pulledBackLosers).toHaveLength(3);
  });

  it("4 on 4 → 5 on 5 when more arrive: winners take one more from the line", () => {
    const plan = planNextGame({ winners: winners.slice(0, 4), losers: losers.slice(0, 4), queue: ["q1", "q2", "q3", "q4", "q5", "q6"], teamSize: 5, rng: seededRng(1) });
    expect(plan.stayOn).toHaveLength(5);
    expect(plan.winnersTopUp).toEqual(["q1"]);
    expect(plan.challengers).toEqual(["q2", "q3", "q4", "q5", "q6"]);
    expect(plan.winnersBenched).toEqual([]);
  });

  it("5 on 5 → 4 on 4 when people leave: a random winner sits out at the front of the line", () => {
    const plan = planNextGame({ winners, losers: losers.slice(0, 4), queue: [], teamSize: 4, rng: seededRng(3) });
    expect(plan.stayOn).toHaveLength(4);
    expect(plan.winnersBenched).toHaveLength(1);
    expectSameMembers([...plan.stayOn, ...plan.winnersBenched], winners);
    expect(plan.queueAfter[0]).toBe(plan.winnersBenched[0]);
    expectSameMembers(plan.challengers, losers.slice(0, 4));
  });

  it("a full day: three games in a row keep everyone in exactly one place", () => {
    let teamW = ["a1", "a2", "a3", "a4", "a5"];
    let teamL = ["b1", "b2", "b3", "b4", "b5"];
    let queue = ["c1", "c2", "c3", "c4", "c5", "c6", "c7"];
    const everyone = [...teamW, ...teamL, ...queue];
    for (let game = 0; game < 3; game++) {
      const plan = planNextGame({ winners: teamW, losers: teamL, queue, teamSize: 5, rng: seededRng(game) });
      // Challengers win this time, so the roles swap.
      teamW = plan.challengers;
      teamL = plan.stayOn;
      queue = plan.queueAfter;
      const placed = [...teamW, ...teamL, ...queue];
      expect(new Set(placed).size).toBe(placed.length);
      expectSameMembers(placed, everyone);
    }
  });
});
