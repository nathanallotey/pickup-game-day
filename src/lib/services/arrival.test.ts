/**
 * Service tests for "I'm here", the admin attendance checklist and adding players by hand,
 * against an in-memory Postgres running the real migrations.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedGameDay, startTestDatabase, type TestDatabase } from "@/test/test-database";
import type { GameDayState } from "@/lib/game-day/public-state";
import { seededRng } from "@/lib/line/random";

let database: TestDatabase;
let arrival: typeof import("./arrival");
let court: typeof import("./court");
let loadState: typeof import("@/lib/game-day/load-state");
let adminId: string;

beforeAll(async () => {
  database = await startTestDatabase();
  arrival = await import("./arrival");
  court = await import("./court");
  loadState = await import("@/lib/game-day/load-state");
  const { rows } = await database.db.query<{ id: string }>(
    `insert into admins (email, is_owner) values ('owner@example.com', true) returning id`,
  );
  adminId = rows[0].id;
}, 30_000);

afterAll(async () => {
  await database?.stop();
});

/** Seed a game day starting in an hour (check-in open), nobody here yet. */
async function gameDayStartingSoon(code: string, yes: number) {
  await seedGameDay(database.db, code, yes, 0);
  await database.db.query(
    `update game_days set starts_at = now() + interval '1 hour', rsvp_closes_at = now() - interval '1 hour' where code = $1`,
    [code],
  );
}
async function playerId(n: number): Promise<string> {
  const { rows } = await database.db.query<{ id: string }>(`select id from players where first_name = $1`, [`P${n}`]);
  return rows[0].id;
}
async function entryId(code: string, n: number): Promise<string> {
  const { rows } = await database.db.query<{ id: string }>(
    `select le.id from line_entries le join game_days gd on gd.id = le.game_day_id join players p on p.id = le.player_id
     where gd.code = $1 and p.first_name = $2`,
    [code, `P${n}`],
  );
  return rows[0].id;
}
async function state(code: string, viewer: string | null = null): Promise<GameDayState> {
  const result = await loadState.loadGameDayState(code, viewer);
  if (!result) throw new Error(`no game day ${code}`);
  return result;
}
async function setTeamSize(code: string, teamSize: number) {
  await database.db.query(`update game_days set team_size = $2 where code = $1`, [code, teamSize]);
}
async function giveEmail(n: number) {
  await database.db.query(`update players set email = $1 where first_name = $2`, [`p${n}@example.com`, `P${n}`]);
}
const names = (players: { name: string }[]) => players.map((p) => p.name.replace(" T.", ""));
const checkIn = async (code: string, n: number, who: "self" | "guest" = "self") =>
  arrival.checkIn({ code, playerId: await playerId(n), who, now: new Date() });

describe("I'm here", () => {
  it("is closed outside the check-in window", async () => {
    await seedGameDay(database.db, "20261210-MDYMCA", 10, 0); // starts days from now
    expect(await checkIn("20261210-MDYMCA", 1)).toEqual({ ok: false, error: "check_in_closed" });
  });

  it("arrival order, not RSVP order, decides game 1 and who's up next", async () => {
    const code = "20261211-MDYMCA";
    await gameDayStartingSoon(code, 12);
    // P12 arrives first … P1 last.
    for (let n = 12; n >= 1; n--) {
      expect((await checkIn(code, n)).ok).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 2)); // distinct arrival times
    }
    const before = (await state(code)).gameDay.court;
    expect(before.source).toBe("arrivals");
    expect(names(before.here).slice(0, 3)).toEqual(["P12", "P11", "P10"]);
    const gameOne = [...names(before.current!.teamA), ...names(before.current!.teamB)].sort();
    expect(gameOne).toEqual(["P10", "P11", "P12", "P3", "P4", "P5", "P6", "P7", "P8", "P9"].sort());
    expect(names(before.upNext)).toEqual(["P2", "P1"]);

    expect((await court.recordWinner({ code, gameNumber: 1, winner: "A", now: new Date(), rng: seededRng(1) })).ok).toBe(true);
    const during = (await state(code)).gameDay.court;
    expect(names(during.current!.teamB).slice(0, 2)).toEqual(["P2", "P1"]); // the two waiting came up
  });

  it("tells the player their arrival spot, and is safe to tap twice", async () => {
    const code = "20261212-MDYMCA";
    await gameDayStartingSoon(code, 4);
    await checkIn(code, 3);
    await checkIn(code, 1);
    await checkIn(code, 1); // second tap keeps the first arrival time
    const viewer = (await state(code, await playerId(1))).viewer;
    expect(viewer).toMatchObject({ checkedIn: true, arrivalPosition: 2 });
  });

  it("only people on the line can check in; a host checks in their +1", async () => {
    const code = "20261213-MDYMCA";
    await gameDayStartingSoon(code, 3);
    await database.db.query(
      `update line_entries set response = 'no' where id = $1`,
      [await entryId(code, 3)],
    );
    expect(await checkIn(code, 3)).toEqual({ ok: false, error: "not_on_line" });
    expect(await checkIn(code, 1, "guest")).toEqual({ ok: false, error: "no_guest" });

    await database.db.query(
      `insert into line_entries (game_day_id, host_entry_id, first_name, last_name, response, line_key)
       select game_day_id, id, 'Jordan', 'Bell', 'yes', now() from line_entries where id = $1`,
      [await entryId(code, 1)],
    );
    expect((await checkIn(code, 1, "guest")).ok).toBe(true);
    const viewer = (await state(code, await playerId(1))).viewer;
    expect(viewer).toMatchObject({ checkedIn: false, guest: { name: "Jordan B.", checkedIn: true } });
  });
});

describe("admin attendance and walk-ins", () => {
  it("a no-show leaves the court line; marking them here again puts them at the back", async () => {
    const code = "20261214-MDYMCA";
    await gameDayStartingSoon(code, 3);
    for (const n of [1, 2, 3]) await checkIn(code, n);
    const p1 = await entryId(code, 1);

    expect((await arrival.setAttendance({ code, entryId: p1, attendance: "no_show", now: new Date() })).ok).toBe(true);
    expect(names((await state(code)).gameDay.court.here)).toEqual(["P2", "P3"]);

    await new Promise((resolve) => setTimeout(resolve, 2));
    expect((await arrival.setAttendance({ code, entryId: p1, attendance: "present", now: new Date() })).ok).toBe(true);
    expect(names((await state(code)).gameDay.court.here)).toEqual(["P2", "P3", "P1"]);
  });

  it("adds walk-ins after the cutoff: a registered player who said No, and a name-only newcomer", async () => {
    const code = "20261215-MDYMCA";
    await gameDayStartingSoon(code, 2);
    await checkIn(code, 1);
    await database.db.query(`update line_entries set response = 'no' where id = $1`, [await entryId(code, 2)]);

    const registered = await arrival.addPlayer({ code, who: { playerId: await playerId(2) }, checkIn: true, adminId, now: new Date() });
    expect(registered.ok).toBe(true);
    const newcomer = await arrival.addPlayer({ code, who: { firstName: "Walk", lastName: "Inn" }, checkIn: true, adminId, now: new Date() });
    expect(newcomer.ok).toBe(true);

    const { gameDay } = await state(code);
    expect(gameDay.count).toBe(3);
    expect(names(gameDay.court.here)).toEqual(["P1", "P2", "Walk I."]);

    expect(await arrival.addPlayer({ code, who: { playerId: await playerId(1) }, checkIn: true, adminId, now: new Date() })).toEqual({
      ok: false,
      error: "already_on_line",
    });
  });

  it("adds players ahead of time without checking them in", async () => {
    const code = "20261216-MDYMCA";
    await seedGameDay(database.db, code, 8, 0); // starts days from now
    await setTeamSize(code, 5);
    const p9 = await playerId(9);
    await giveEmail(9);

    // A creator (no admin id) adds a registered player and a name-only newcomer.
    const registered = await arrival.addPlayer({ code, who: { playerId: p9 }, checkIn: false, adminId: null, now: new Date() });
    expect(registered.ok).toBe(true);
    const newcomer = await arrival.addPlayer({ code, who: { firstName: "Early", lastName: "Bird" }, checkIn: false, adminId, now: new Date() });
    expect(newcomer.ok).toBe(true);
    if (!registered.ok || !newcomer.ok) return;

    const { gameDay } = await state(code);
    expect(gameDay).toMatchObject({ count: 10, isConfirmed: true });
    expect(names(gameDay.inLine.slice(-2))).toEqual(["P9", "Early B."]);
    expect(gameDay.court.here).toHaveLength(0);

    const { rows } = await database.db.query<{ attendance: string; arrived_at: Date | null; source: string; added_by_admin_id: string | null }>(
      `select attendance, arrived_at, source, added_by_admin_id from line_entries where id = any($1::uuid[]) order by first_name nulls first`,
      [[registered.value.entryId, newcomer.value.entryId]],
    );
    expect(rows).toEqual([
      { attendance: "unknown", arrived_at: null, source: "walk_in", added_by_admin_id: null },
      { attendance: "unknown", arrived_at: null, source: "walk_in", added_by_admin_id: adminId },
    ]);
    // Reaching 10 by hand confirms the game day like any Yes, so the Confirmed email queues.
    expect(newcomer.value.queuedEmailIds.length).toBeGreaterThan(0);
  });

  it("a registered player added ahead of time checks themselves in on the day", async () => {
    const code = "20261217-MDYMCA";
    await gameDayStartingSoon(code, 2);
    expect((await arrival.addPlayer({ code, who: { playerId: await playerId(3) }, checkIn: false, adminId, now: new Date() })).ok).toBe(true);
    expect((await state(code)).gameDay.court.here).toHaveLength(0);

    expect((await checkIn(code, 3)).ok).toBe(true);
    expect(names((await state(code)).gameDay.court.here)).toEqual(["P3"]);
  });
});
