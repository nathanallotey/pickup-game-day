import { describe, expect, it } from "vitest";
import { buildGameDayState, mapsUrl, shortName, type BuildInput, type RosterRow } from "./public-state";

const base = Date.parse("2026-11-02T20:00:00Z");
const at = (minute: number) => new Date(base + minute * 60_000);

function player(n: number, extra: Partial<RosterRow> = {}): RosterRow {
  return {
    entryId: `e${n}`,
    hostEntryId: null,
    response: "yes",
    lineKey: at(n),
    playerId: `p${n}`,
    playerFirstName: `First${n}`,
    playerLastName: `Last${n}`,
    entryFirstName: null,
    entryLastName: null,
    heightIn: 70 + n,
    weightLb: 170 + n,
    courtState: "waiting",
    queueKey: null,
    queueTiebreak: 0,
    attendance: "unknown",
    arrivedAt: null,
    source: "rsvp",
    ...extra,
  };
}

function input(rows: RosterRow[], viewerN: number | null = null, now = at(100)): BuildInput {
  return {
    gameDay: {
      id: "gd1",
      code: "20261104-MDYMCA",
      startsAt: new Date("2026-11-05T00:30:00Z"),
      rsvpClosesAt: new Date("2026-11-04T05:59:00Z"),
      status: "scheduled",
      version: 3,
    },
    location: { name: "M.D. Anderson YMCA", address: "705 Cavalcade St, Houston, TX 77009" },
    rows,
    viewer: viewerN === null ? null : { id: `p${viewerN}`, firstName: `First${viewerN}`, lastName: `Last${viewerN}` },
    now,
  };
}

const twelve = () => Array.from({ length: 12 }, (_, i) => player(i + 1));

describe("public game day state", () => {
  it("splits the line into the confirmed 10 and the waiting list, in order", () => {
    const { gameDay } = buildGameDayState(input(twelve()));
    expect(gameDay.count).toBe(12);
    expect(gameDay.isConfirmed).toBe(true);
    expect(gameDay.inLine.map((e) => e.name)).toEqual(Array.from({ length: 10 }, (_, i) => `First${i + 1} L.`));
    expect(gameDay.waiting.map((e) => e.name)).toEqual(["First11 L.", "First12 L."]);
  });

  it("shows height and weight on the roster", () => {
    const { gameDay } = buildGameDayState(input([player(1)]));
    expect(gameDay.inLine[0]).toMatchObject({ heightIn: 71, weightLb: 171 });
  });

  it("never includes phone, email, or age, even if the row carried them", () => {
    const leaky = { ...player(1), phoneE164: "+17135550101", email: "secret@example.com", age: 33, birthYear: 1993 };
    const json = JSON.stringify(buildGameDayState(input([leaky as RosterRow], 1)));
    expect(json).not.toContain("7135550101");
    expect(json).not.toContain("secret@example.com");
    expect(json).not.toMatch(/"age"|birth/i);
    expect(json).not.toMatch(/phone|email/i);
  });

  it("labels a +1 with who brought them", () => {
    const rows = [
      player(1),
      { ...player(2), playerId: null, playerFirstName: null, playerLastName: null, entryFirstName: "Jordan", entryLastName: "Bell", hostEntryId: "e1", heightIn: null, weightLb: null },
    ];
    const { gameDay } = buildGameDayState(input(rows));
    expect(gameDay.inLine[1]).toMatchObject({ name: "Jordan B.", isGuest: true, broughtBy: "First1 L." });
  });

  it("tells the viewer where they stand", () => {
    expect(buildGameDayState(input(twelve(), 4)).viewer).toMatchObject({ status: "in", position: 4, waitingPosition: null });
    expect(buildGameDayState(input(twelve(), 12)).viewer).toMatchObject({ status: "waiting", position: 12, waitingPosition: 2 });
    const out = twelve().map((row) => (row.playerId === "p3" ? { ...row, response: "no" as const, lineKey: null } : row));
    expect(buildGameDayState(input(out, 3)).viewer).toMatchObject({ status: "out", position: null });
    expect(buildGameDayState(input(twelve(), 99)).viewer).toMatchObject({ status: "none" });
  });

  it("shows the viewer's own +1", () => {
    const rows = [
      ...twelve(),
      { ...player(13), playerId: null, playerFirstName: null, playerLastName: null, entryFirstName: "Jordan", entryLastName: "Bell", hostEntryId: "e2" },
    ];
    expect(buildGameDayState(input(rows, 2)).viewer?.guest).toEqual({
      entryId: "e13",
      name: "Jordan B.",
      firstName: "Jordan",
      lastName: "Bell",
      status: "waiting",
      checkedIn: false,
    });
  });

  it("says whether RSVPs are still open", () => {
    expect(buildGameDayState(input([], null, new Date("2026-11-04T05:58:00Z"))).gameDay.rsvpOpen).toBe(true);
    expect(buildGameDayState(input([], null, new Date("2026-11-04T06:00:00Z"))).gameDay.rsvpOpen).toBe(false);
  });
});

describe("helpers", () => {
  it("shortName uses first name and last initial", () => {
    expect(shortName("Marcus", "reed")).toBe("Marcus R.");
    expect(shortName("Prince", "")).toBe("Prince");
  });

  it("mapsUrl opens a search for the place", () => {
    expect(mapsUrl("M.D. Anderson YMCA", "705 Cavalcade St, Houston, TX 77009")).toBe(
      "https://www.google.com/maps/search/?api=1&query=M.D.%20Anderson%20YMCA%2C%20705%20Cavalcade%20St%2C%20Houston%2C%20TX%2077009",
    );
  });
});

describe("court view", () => {
  it("before 10 are in: no teams yet", () => {
    const { court } = buildGameDayState(input(twelve().slice(0, 9))).gameDay;
    expect(court.phase).toBe("before");
    expect(court.current).toBeNull();
  });

  it("once 10 are in: tentative Team A and Team B with heights, and the waiting list is Up Next", () => {
    const { court } = buildGameDayState(input(twelve())).gameDay;
    expect(court.current).toMatchObject({ number: 1, tentative: true, mode: "height" });
    expect(court.current?.teamA).toHaveLength(5);
    expect(court.current?.teamB).toHaveLength(5);
    expect(court.current?.teamA[0]).toMatchObject({ name: "First10 L.", heightIn: 80 }); // tallest picks first
    expect(court.upNext.map((p) => p.name)).toEqual(["First11 L.", "First12 L."]);
  });

  it("during play: the current game, Up Next from the court line, and history newest first", () => {
    const rows = twelve().map((row) => {
      const n = Number(row.entryId.slice(1));
      // Game 2 on court: 1–5 (A, winners) vs 11, 12, 6, 7, 8 (B). 9 and 10 lost and went to the back.
      const onCourt = [1, 2, 3, 4, 5, 11, 12, 6, 7, 8].includes(n);
      return {
        ...row,
        attendance: "present" as const,
        arrivedAt: at(100 + n),
        courtState: onCourt ? ("on_court" as const) : ("waiting" as const),
        queueKey: n === 9 || n === 10 ? at(200) : null,
        queueTiebreak: n === 10 ? 0 : 1,
      };
    });
    const games = [
      { id: "g1", number: 1, status: "done" as const, winner: "A" as const, teamSize: 5 },
      { id: "g2", number: 2, status: "playing" as const, winner: null, teamSize: 5 },
    ];
    const gamePlayers = [
      ...[1, 2, 3, 4, 5].map((n) => ({ gameId: "g1", entryId: `e${n}`, team: "A" as const })),
      ...[6, 7, 8, 9, 10].map((n) => ({ gameId: "g1", entryId: `e${n}`, team: "B" as const })),
      ...[1, 2, 3, 4, 5].map((n) => ({ gameId: "g2", entryId: `e${n}`, team: "A" as const })),
      ...[11, 12, 6, 7, 8].map((n) => ({ gameId: "g2", entryId: `e${n}`, team: "B" as const })),
    ];
    const { court } = buildGameDayState({ ...input(rows), games, gamePlayers }).gameDay;
    expect(court.phase).toBe("playing");
    expect(court.current).toMatchObject({ number: 2, tentative: false });
    expect(court.current?.teamB.map((p) => p.entryId)).toEqual(["e11", "e12", "e6", "e7", "e8"]);
    expect(court.upNext.map((p) => p.entryId)).toEqual(["e10", "e9"]); // random tiebreak order
    expect(court.history).toEqual([expect.objectContaining({ number: 1, winner: "A" })]);
  });

  it("someone who dropped mid-session disappears from the court but stays in history", () => {
    const rows = twelve().map((row) => ({
      ...row,
      attendance: "present" as const,
      arrivedAt: at(100),
      ...(row.entryId === "e1" ? { response: "no" as const } : {}),
    }));
    const games = [
      { id: "g1", number: 1, status: "done" as const, winner: "B" as const, teamSize: 5 },
      { id: "g2", number: 2, status: "playing" as const, winner: null, teamSize: 5 },
    ];
    const gamePlayers = [
      { gameId: "g1", entryId: "e1", team: "A" as const },
      { gameId: "g2", entryId: "e1", team: "A" as const },
      { gameId: "g2", entryId: "e2", team: "A" as const },
    ];
    const { court } = buildGameDayState({ ...input(rows), games, gamePlayers }).gameDay;
    expect(court.current?.teamA.map((p) => p.entryId)).toEqual(["e2"]);
    expect(court.history[0].teamA.map((p) => p.entryId)).toEqual(["e1"]);
  });
});
