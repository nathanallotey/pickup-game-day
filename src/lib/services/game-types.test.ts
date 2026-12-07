/**
 * Game types (3/4/5 on a side), public game days, the 30-minute RSVP cutoff
 * and keeping score, against an in-memory Postgres running the real migrations.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedGameDay, startTestDatabase, type TestDatabase } from "@/test/test-database";
import type { PublicCourt } from "@/lib/game-day/public-state";
import { seededRng } from "@/lib/line/random";

let database: TestDatabase;
// Imported after the test database sets DATABASE_URL.
let court: typeof import("./court");
let settings: typeof import("./game-day-settings");
let schedule: typeof import("./schedule");
let loadState: typeof import("@/lib/game-day/load-state");
let activeList: typeof import("@/lib/game-day/active-list");

beforeAll(async () => {
  database = await startTestDatabase();
  court = await import("./court");
  settings = await import("./game-day-settings");
  schedule = await import("./schedule");
  loadState = await import("@/lib/game-day/load-state");
  activeList = await import("@/lib/game-day/active-list");
}, 30_000);

afterAll(async () => {
  await database?.stop();
});

async function state(code: string) {
  const loaded = await loadState.loadGameDayState(code, null);
  if (!loaded) throw new Error(`no game day ${code}`);
  return loaded.gameDay;
}
const courtOf = async (code: string): Promise<PublicCourt> => (await state(code)).court;
const record = (code: string, gameNumber: number, winner: "A" | "B", seed = 1) =>
  court.recordWinner({ code, gameNumber, winner, now: new Date(), rng: seededRng(seed) });
const score = (code: string, gameNumber: number, scoreA: number, scoreB: number) =>
  court.setScore({ code, gameNumber, scoreA, scoreB, now: new Date() });
async function setTeamSize(code: string, teamSize: number) {
  await database.db.query(`update game_days set team_size = $2 where code = $1`, [code, teamSize]);
}
async function giveEmails(...ns: number[]) {
  for (const n of ns) await database.db.query(`update players set email = $1 where first_name = $2`, [`p${n}@example.com`, `P${n}`]);
}
async function queuedKinds(code: string) {
  const { rows } = await database.db.query<{ kind: string; name: string }>(
    `select el.kind, p.first_name as name from email_log el
     join players p on p.id = el.player_id join game_days gd on gd.id = el.game_day_id
     where gd.code = $1 order by el.kind, p.first_name`,
    [code],
  );
  return rows;
}

describe("game types", () => {
  it("a 3-on-3 game day confirms at 6 and plays 3 on 3", async () => {
    const code = "20261210-MDYMCA";
    await seedGameDay(database.db, code, 7);
    await setTeamSize(code, 3);
    const day = await state(code);
    expect(day).toMatchObject({ teamSize: 3, rosterSize: 6, count: 7, isConfirmed: true });
    expect(day.waiting).toHaveLength(1);
    expect(day.court.current?.teamA).toHaveLength(3);
    expect(day.court.reducedTeamSize).toBeNull();

    expect((await record(code, 1, "A")).ok).toBe(true);
    const after = await courtOf(code);
    expect(after.current?.teamA).toHaveLength(3);
    expect(after.current?.teamB).toHaveLength(3);
  });

  it("a 4-on-4 game day with 7 here: an admin may run 3 on 3", async () => {
    const code = "20261211-MDYMCA";
    await seedGameDay(database.db, code, 8, 7);
    await setTeamSize(code, 4);
    let c = await courtOf(code);
    expect(c.canOfferFourOnFour).toBe(true);
    expect(c.reducedTeamSize).toBe(3);
    expect(await record(code, 1, "A")).toEqual({ ok: false, error: "not_enough_here" });

    await court.setFourOnFour({ code, enabled: true });
    c = await courtOf(code);
    expect(c.current?.teamA).toHaveLength(3);
    expect((await record(code, 1, "B")).ok).toBe(true);
  });

  it("admin switches 5 on 5 → 4 on 4 with 8 Yes: confirms the game day and queues Game Confirmed once", async () => {
    const code = "20261212-MDYMCA";
    await seedGameDay(database.db, code, 9, 0);
    await giveEmails(1, 2, 3, 4, 5, 6, 7, 8, 9);
    expect((await state(code)).isConfirmed).toBe(false);

    const result = await settings.updateGameDaySettings({ code, teamSize: 4, isPublic: true, now: new Date() });
    expect(result.ok && result.value.queuedEmailIds).toHaveLength(8);
    const day = await state(code);
    expect(day).toMatchObject({ teamSize: 4, rosterSize: 8, isConfirmed: true, isPublic: true });
    expect(day.waiting.map((p) => p.name)).toEqual(["P9 T."]);
    expect((await queuedKinds(code)).every((row) => row.kind === "confirmed")).toBe(true);

    // Back to 5 on 5: unconfirmed again, P9 moves up (You're In), and Game Confirmed never goes twice.
    const back = await settings.updateGameDaySettings({ code, teamSize: 5, isPublic: true, now: new Date() });
    expect(back.ok).toBe(true);
    expect((await state(code)).isConfirmed).toBe(false);
    await settings.updateGameDaySettings({ code, teamSize: 4, isPublic: true, now: new Date() });
    const rows = await queuedKinds(code);
    expect(rows.filter((row) => row.kind === "confirmed")).toHaveLength(8);
    expect(rows.filter((row) => row.kind === "youre_in").map((row) => row.name)).toEqual(["P9"]);
  });

  it("can't change a canceled game day", async () => {
    const code = "20261213-MDYMCA";
    await seedGameDay(database.db, code, 2, 0);
    await database.db.query(`update game_days set status = 'canceled' where code = $1`, [code]);
    expect(await settings.updateGameDaySettings({ code, teamSize: 3, isPublic: false, now: new Date() })).toEqual({
      ok: false,
      error: "game_day_closed",
    });
  });
});

describe("creating game days with a game type and visibility", () => {
  it("saves the game type and public flag; RSVPs close 30 minutes before the start", async () => {
    const { rows } = await database.db.query<{ id: string }>(
      `insert into admins (email, is_owner) values ('owner@example.com', true) returning id`,
    );
    const { rows: locations } = await database.db.query<{ id: string }>(`select id from locations where code = 'MDYMCA'`);
    const result = await schedule.createGameDays({
      startDate: "2027-01-06",
      startTime: "18:00",
      recurring: null,
      location: { locationId: locations[0].id },
      teamSize: 3,
      isPublic: true,
      creator: { kind: "admin", adminId: rows[0].id, email: "owner@example.com" },
      now: new Date("2026-12-07T12:00:00Z"),
    });
    expect(result.ok).toBe(true);
    const { rows: created } = await database.db.query<{ team_size: number; is_public: boolean; starts_at: Date; rsvp_closes_at: Date }>(
      `select team_size, is_public, starts_at, rsvp_closes_at from game_days where code = '20270106-MDYMCA'`,
    );
    expect(created[0]).toMatchObject({ team_size: 3, is_public: true });
    expect(created[0].starts_at.getTime() - created[0].rsvp_closes_at.getTime()).toBe(30 * 60_000);
  });
});

describe("Active Game Days", () => {
  it("lists public game days still taking RSVPs, and nothing private, closed or canceled", async () => {
    const closed = "20271103-MDYMCA"; // 6:30 PM Nov 3: RSVPs closed at 6:00 PM
    const open = "20271104-MDYMCA";
    const privateDay = "20271105-MDYMCA";
    const canceled = "20271106-MDYMCA";
    for (const code of [open, privateDay, closed, canceled]) await seedGameDay(database.db, code, 3, 0);
    await database.db.query(`update game_days set is_public = true where code in ($1, $2, $3)`, [open, closed, canceled]);
    await database.db.query(`update game_days set status = 'canceled' where code = $1`, [canceled]);
    const now = new Date("2027-11-04T00:15:00Z"); // 6:15 PM CST Nov 3
    await database.db.query(`update game_days set rsvp_closes_at = starts_at - interval '30 minutes' where code in ($1, $2, $3, $4)`, [
      open,
      privateDay,
      closed,
      canceled,
    ]);

    const list = await activeList.listActiveGameDays(now);
    const codes = list.map((day) => day.code);
    expect(codes).toContain(open);
    expect(codes).not.toContain(privateDay);
    expect(codes).not.toContain(closed);
    expect(codes).not.toContain(canceled);
    expect(list.find((day) => day.code === open)).toMatchObject({ teamSize: 5, rosterSize: 10, count: 3, isConfirmed: false });
  });
});

describe("keeping score", () => {
  it("scoring game 1 puts it on court with the tentative teams; the score shows on every phone", async () => {
    const code = "20261214-MDYMCA";
    await seedGameDay(database.db, code, 12);
    const before = await courtOf(code);
    expect(before.current?.tentative).toBe(true);

    expect(await score(code, 1, 2, 0)).toEqual({ ok: true, value: { gameNumber: 1 } });
    const during = await courtOf(code);
    expect(during.current).toMatchObject({ number: 1, tentative: false, scoreA: 2, scoreB: 0 });
    expect(during.current?.teamA.map((p) => p.name)).toEqual(before.current?.teamA.map((p) => p.name));
    expect(during.upNext.map((p) => p.name)).toEqual(before.upNext.map((p) => p.name));

    expect((await score(code, 1, 21, 18)).ok).toBe(true);
    expect((await record(code, 1, "A")).ok).toBe(true);
    const after = await courtOf(code);
    expect(after.history[0]).toMatchObject({ number: 1, winner: "A", scoreA: 21, scoreB: 18 });
    expect(after.current).toMatchObject({ number: 2, scoreA: null, scoreB: null });

    // Undo keeps the scored game 1 on court (it was never the automatic tentative game).
    expect((await court.undoLastResult({ code, finishedGame: 1 })).ok).toBe(true);
    expect((await courtOf(code)).current).toMatchObject({ number: 1, tentative: false, winner: null, scoreA: 21, scoreB: 18 });
  });

  it("guards: whole numbers only, not before enough are here, and not on a finished game", async () => {
    const code = "20261215-MDYMCA";
    await seedGameDay(database.db, code, 12, 9);
    expect(await score(code, 1, -1, 0)).toEqual({ ok: false, error: "invalid_score" });
    expect(await score(code, 1, 1.5, 0)).toEqual({ ok: false, error: "invalid_score" });
    expect(await score(code, 1, 1, 0)).toEqual({ ok: false, error: "not_enough_here" });

    await database.db.query(
      `update line_entries set attendance = 'present', arrived_at = now(), queue_key = now()
       where game_day_id = (select id from game_days where code = $1)`,
      [code],
    );
    await record(code, 1, "B");
    expect(await score(code, 1, 5, 3)).toEqual({ ok: false, error: "stale" });
    expect(await score(code, 2, 5, 3)).toEqual({ ok: true, value: { gameNumber: 2 } });
  });
});
