/**
 * Service tests: the real recordWinner / undoLastResult transactions against
 * an in-memory Postgres running the real migrations.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedGameDay, startTestDatabase, type TestDatabase } from "@/test/test-database";
import type { PublicCourt } from "@/lib/game-day/public-state";
import { seededRng } from "@/lib/line/random";

let database: TestDatabase;
// Imported after the test database sets DATABASE_URL.
let services: typeof import("./court");
let loadState: typeof import("@/lib/game-day/load-state");

beforeAll(async () => {
  database = await startTestDatabase();
  services = await import("./court");
  loadState = await import("@/lib/game-day/load-state");
}, 30_000);

afterAll(async () => {
  await database?.stop();
});

const names = (players: { name: string }[]) => players.map((p) => p.name);
async function court(code: string): Promise<PublicCourt> {
  const state = await loadState.loadGameDayState(code, null);
  if (!state) throw new Error(`no game day ${code}`);
  return state.gameDay.court;
}
async function lineRows(code: string) {
  const { rows } = await database.db.query(
    `select le.id, le.court_state, le.queue_key, le.queue_tiebreak
     from line_entries le join game_days gd on gd.id = le.game_day_id
     where gd.code = $1 order by le.id`,
    [code],
  );
  return rows;
}
const record = (code: string, gameNumber: number, winner: "A" | "B", seed = 1) =>
  services.recordWinner({ code, gameNumber, winner, now: new Date(), rng: seededRng(seed) });

describe("Who won? and Undo, against the real schema", () => {
  it("refuses a result before 10 are here", async () => {
    await seedGameDay(database.db, "20261201-MDYMCA", 12, 9); // 12 said Yes, only 9 checked in
    expect(await record("20261201-MDYMCA", 1, "A")).toEqual({ ok: false, error: "not_enough_here" });
  });

  it("undoing game 1 goes back to the same tentative teams", async () => {
    const code = "20261202-MDYMCA";
    await seedGameDay(database.db, code, 12);
    const before = await court(code);
    expect(before.phase).toBe("before");

    expect(await record(code, 1, "A")).toEqual({ ok: true, value: { finishedGame: 1, nextGame: 2 } });
    const during = await court(code);
    expect(during.current?.number).toBe(2);
    expect(names(during.current!.teamA)).toEqual(names(before.current!.teamA)); // winners stayed
    expect(during.history).toHaveLength(1);

    expect(await services.undoLastResult({ code, finishedGame: 1 })).toEqual({ ok: true, value: { undoneGame: 1 } });
    const after = await court(code);
    expect(after).toEqual(before);

    const { rows } = await database.db.query<{ status: string; on_court: number; games: number }>(
      `select gd.status,
              (select count(*)::int from line_entries le where le.game_day_id = gd.id and le.court_state = 'on_court') as on_court,
              (select count(*)::int from games g where g.game_day_id = gd.id) as games
       from game_days gd where gd.code = $1`,
      [code],
    );
    expect(rows[0]).toEqual({ status: "scheduled", on_court: 0, games: 0 });
  });

  it("undoing game 2 puts game 2 back on court and the losers back in their old spots", async () => {
    const code = "20261203-MDYMCA";
    await seedGameDay(database.db, code, 13); // 3 waiting
    await record(code, 1, "B", 7);
    const game2 = await court(code);
    const rowsDuringGame2 = await lineRows(code);

    await record(code, 2, "A", 8); // challengers win; some losers go to the back
    const game3 = await court(code);
    expect(game3.current?.number).toBe(3);
    expect(game3.history.map((g) => g.number)).toEqual([2, 1]);
    expect(await lineRows(code)).not.toEqual(rowsDuringGame2);

    expect(await services.undoLastResult({ code, finishedGame: 2 })).toEqual({ ok: true, value: { undoneGame: 2 } });
    expect(await court(code)).toEqual(game2);
    // Not just the screen: every line entry's court state and queue position is exactly as before.
    expect(await lineRows(code)).toEqual(rowsDuringGame2);

    // And the game can be recorded again, this time correctly.
    expect(await record(code, 2, "B", 9)).toEqual({ ok: true, value: { finishedGame: 2, nextGame: 3 } });
    expect((await court(code)).history[0]).toMatchObject({ number: 2, winner: "B" });
  });

  it("guards against double taps and stale screens", async () => {
    const code = "20261204-MDYMCA";
    await seedGameDay(database.db, code, 10);
    expect(await services.undoLastResult({ code, finishedGame: 1 })).toEqual({ ok: false, error: "nothing_to_undo" });

    await record(code, 1, "A");
    expect(await record(code, 1, "A")).toEqual({ ok: false, error: "stale" }); // second tap on game 1
    expect(await services.undoLastResult({ code, finishedGame: 5 })).toEqual({ ok: false, error: "stale" });

    expect((await services.undoLastResult({ code, finishedGame: 1 })).ok).toBe(true);
    expect(await services.undoLastResult({ code, finishedGame: 1 })).toEqual({ ok: false, error: "nothing_to_undo" });
  });

  it("nobody waiting: the losers run it back, and undo still restores", async () => {
    const code = "20261205-MDYMCA";
    await seedGameDay(database.db, code, 10);
    await record(code, 1, "A");
    const game2 = await court(code);
    expect(game2.current?.teamB).toHaveLength(5);
    expect(game2.upNext).toEqual([]);
    await record(code, 2, "B");
    expect((await services.undoLastResult({ code, finishedGame: 2 })).ok).toBe(true);
    expect(await court(code)).toEqual(game2);
  });
});

describe("4 on 4", () => {
  const allow = (code: string, enabled: boolean) => services.setFourOnFour({ code, enabled });
  const sizeOf = async (code: string) => {
    const c = await court(code);
    return { current: c.currentTeamSize, next: c.teamSize, a: c.current?.teamA.length ?? 0, b: c.current?.teamB.length ?? 0 };
  };

  it("with 9 here: no game until an admin runs 4 on 4, then game 1 is the first 8", async () => {
    const code = "20261206-MDYMCA";
    await seedGameDay(database.db, code, 12, 9);
    expect(await record(code, 1, "A")).toEqual({ ok: false, error: "not_enough_here" });
    expect((await court(code)).canOfferFourOnFour).toBe(true);

    await allow(code, true);
    const before = await court(code);
    expect(before.current?.teamA).toHaveLength(4);
    expect(before.upNext.map((p) => p.name)).toEqual(["P9 T."]);

    expect((await record(code, 1, "B")).ok).toBe(true);
    expect(await sizeOf(code)).toEqual({ current: 4, next: 4, a: 4, b: 4 });
  });

  it("goes back to 5 on 5 when the 10th arrives: winners add one from the front of the line", async () => {
    const code = "20261207-MDYMCA";
    await seedGameDay(database.db, code, 12, 9);
    await allow(code, true);
    await record(code, 1, "A"); // game 2 is 4 on 4
    await database.db.query(
      `update line_entries set attendance = 'present', arrived_at = now(), queue_key = now()
       where id = (select le.id from line_entries le join players p on p.id = le.player_id
                   join game_days gd on gd.id = le.game_day_id where gd.code = $1 and p.first_name = 'P10')`,
      [code],
    );
    expect((await court(code)).teamSize).toBe(5); // next game will be 5 on 5
    await record(code, 2, "A");
    expect(await sizeOf(code)).toEqual({ current: 5, next: 5, a: 5, b: 5 });
  });

  it("drops to 4 on 4 when people leave: a winner sits out at the front of the line, and Undo restores it", async () => {
    const code = "20261208-MDYMCA";
    await seedGameDay(database.db, code, 10);
    await allow(code, true);
    await record(code, 1, "A"); // game 2: 5 on 5, nobody waiting
    const game2 = await court(code);
    const rowsDuringGame2 = await lineRows(code);
    // Someone on the losing side leaves: 9 here.
    const leaver = game2.current!.teamB[0].entryId;
    await database.db.query(`update line_entries set attendance = 'no_show' where id = $1`, [leaver]);

    await record(code, 2, "A");
    const game3 = await court(code);
    expect(game3.currentTeamSize).toBe(4);
    expect(game3.current?.teamA).toHaveLength(4);
    expect(game3.current?.teamB).toHaveLength(4);
    const benched = game3.upNext[0].entryId;
    expect(game2.current!.teamA.map((p) => p.entryId)).toContain(benched); // a winner, first in line

    expect((await services.undoLastResult({ code, finishedGame: 2 })).ok).toBe(true);
    await database.db.query(`update line_entries set attendance = 'present' where id = $1`, [leaver]);
    expect(await lineRows(code)).toEqual(rowsDuringGame2);
  });
});

describe("admin-set teams", () => {
  async function entryIds(code: string, ...ns: number[]): Promise<string[]> {
    const ids: string[] = [];
    for (const n of ns) {
      const { rows } = await database.db.query<{ id: string }>(
        `select le.id from line_entries le join players p on p.id = le.player_id
         join game_days gd on gd.id = le.game_day_id where gd.code = $1 and p.first_name = $2`,
        [code, `P${n}`],
      );
      ids.push(rows[0].id);
    }
    return ids;
  }
  const short = (players: { name: string }[]) => players.map((p) => p.name.replace(" T.", ""));
  const setTeams = (code: string, gameNumber: number, teamA: string[], teamB: string[]) =>
    services.setTeams({ code, gameNumber, teamA, teamB, now: new Date() });

  it("setting game 1's teams puts them on court; waiting players stay in arrival order", async () => {
    const code = "20261210-MDYMCA";
    await seedGameDay(database.db, code, 12); // P1..P12 here, in that order
    const result = await setTeams(code, 1, await entryIds(code, 11, 12, 3, 4, 5), await entryIds(code, 6, 7, 8, 9, 10));
    expect(result).toEqual({ ok: true, value: { gameNumber: 1 } });

    const c = await court(code);
    expect(c.phase).toBe("playing");
    expect(c.current).toMatchObject({ number: 1, tentative: false, setByAdmin: true });
    expect(short(c.current!.teamA)).toEqual(["P11", "P12", "P3", "P4", "P5"]);
    expect(short(c.upNext)).toEqual(["P1", "P2"]); // not picked: still next, in arrival order
  });

  it("Who won? rotates from the admin's teams, and Undo keeps them (no going back to automatic teams)", async () => {
    const code = "20261211-MDYMCA";
    await seedGameDay(database.db, code, 12);
    const teamA = await entryIds(code, 11, 12, 3, 4, 5);
    const teamB = await entryIds(code, 6, 7, 8, 9, 10);
    await setTeams(code, 1, teamA, teamB);
    const game1 = await court(code);

    expect((await record(code, 1, "A")).ok).toBe(true);
    const game2 = await court(code);
    expect(short(game2.current!.teamA)).toEqual(["P11", "P12", "P3", "P4", "P5"]); // winners stayed
    expect(short(game2.current!.teamB).slice(0, 2)).toEqual(["P1", "P2"]); // the line came up

    expect((await services.undoLastResult({ code, finishedGame: 1 })).ok).toBe(true);
    expect(await court(code)).toEqual(game1);
  });

  it("swapping in a waiting player mid-session: the replaced player goes to the front of the line", async () => {
    const code = "20261212-MDYMCA";
    await seedGameDay(database.db, code, 13); // P11..P13 waiting
    await record(code, 1, "A"); // game 2 on court
    const before = await court(code);
    const teamA = before.current!.teamA.map((p) => p.entryId);
    const teamB = before.current!.teamB.map((p) => p.entryId);
    const waiting = before.upNext[0].entryId;
    const replaced = teamB[0];

    expect((await setTeams(code, 2, teamA, [waiting, ...teamB.slice(1)])).ok).toBe(true);
    const after = await court(code);
    expect(after.current?.teamB.map((p) => p.entryId)).toEqual([waiting, ...teamB.slice(1)]);
    expect(after.current?.setByAdmin).toBe(true);
    expect(after.upNext[0].entryId).toBe(replaced);
    expect(after.upNext.map((p) => p.entryId)).not.toContain(waiting);
  });

  it("moving players between teams keeps everyone on court", async () => {
    const code = "20261213-MDYMCA";
    await seedGameDay(database.db, code, 10);
    await record(code, 1, "A");
    const c = await court(code);
    const a = c.current!.teamA.map((p) => p.entryId);
    const b = c.current!.teamB.map((p) => p.entryId);
    expect((await setTeams(code, 2, [b[0], ...a.slice(1)], [a[0], ...b.slice(1)])).ok).toBe(true);
    const after = await court(code);
    expect(after.current?.teamA[0].entryId).toBe(b[0]);
    expect(after.upNext).toEqual([]);
  });

  it("guards: only players who are here, and a stale screen is refused", async () => {
    const code = "20261214-MDYMCA";
    await seedGameDay(database.db, code, 12, 10); // P11, P12 said Yes but aren't here
    const notHere = await entryIds(code, 11);
    expect(await setTeams(code, 1, [...notHere, ...(await entryIds(code, 2, 3))], await entryIds(code, 4, 5))).toEqual({
      ok: false,
      error: "not_here",
    });
    expect(await setTeams(code, 2, await entryIds(code, 1), await entryIds(code, 2))).toEqual({ ok: false, error: "stale" });
    expect(await setTeams(code, 1, [], await entryIds(code, 2))).toEqual({ ok: false, error: "empty_team" });
  });
});
