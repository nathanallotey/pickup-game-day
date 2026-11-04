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
