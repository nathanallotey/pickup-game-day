/** Deleting a game day, against an in-memory Postgres running the real migrations. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedGameDay, startTestDatabase, type TestDatabase } from "@/test/test-database";
import { seededRng } from "@/lib/line/random";

let database: TestDatabase;
// Imported after the test database sets DATABASE_URL.
let service: typeof import("./delete-game-day");
let court: typeof import("./court");
let loadState: typeof import("@/lib/game-day/load-state");

beforeAll(async () => {
  database = await startTestDatabase();
  service = await import("./delete-game-day");
  court = await import("./court");
  loadState = await import("@/lib/game-day/load-state");
}, 30_000);

afterAll(async () => {
  await database?.stop();
});

async function countFor(table: string, code: string): Promise<number> {
  const { rows } = await database.db.query<{ n: number }>(
    `select count(*)::int as n from ${table} t join game_days gd on gd.id = t.game_day_id where gd.code = $1`,
    [code],
  );
  return rows[0].n;
}

describe("deleteGameDay", () => {
  it("removes the game day with its line, games and emails, and keeps the players", async () => {
    const code = "20261220-MDYMCA";
    await seedGameDay(database.db, code, 11);
    expect((await court.setScore({ code, gameNumber: 1, scoreA: 3, scoreB: 2, now: new Date() })).ok).toBe(true);
    expect((await court.recordWinner({ code, gameNumber: 1, winner: "A", now: new Date(), rng: seededRng(1) })).ok).toBe(true);
    await database.db.query(
      `insert into email_log (game_day_id, player_id, kind, dedupe_key)
       select gd.id, le.player_id, 'confirmed', 'v1' from game_days gd join line_entries le on le.game_day_id = gd.id
       where gd.code = $1 and le.player_id is not null limit 1`,
      [code],
    );
    expect(await countFor("games", code)).toBe(2);
    expect(await countFor("email_log", code)).toBe(1);
    const { rows: before } = await database.db.query<{ n: number }>(`select count(*)::int as n from players`);
    const { rows: entryIds } = await database.db.query<{ id: string }>(
      `select le.id from line_entries le join game_days gd on gd.id = le.game_day_id where gd.code = $1`,
      [code],
    );

    expect(await service.deleteGameDay({ code: code.toLowerCase() })).toEqual({ ok: true, value: { code } });

    expect(await loadState.loadGameDayState(code, null)).toBeNull();
    const { rows: gameDays } = await database.db.query(`select 1 from game_days where code = $1`, [code]);
    expect(gameDays).toHaveLength(0);
    const { rows: orphans } = await database.db.query(
      `select 1 from line_entries where id = any($1::uuid[])
       union all select 1 from game_players where line_entry_id = any($1::uuid[])`,
      [entryIds.map((r) => r.id)],
    );
    expect(orphans).toHaveLength(0);
    const { rows: after } = await database.db.query<{ n: number }>(`select count(*)::int as n from players`);
    expect(after[0].n).toBe(before[0].n);
  });

  it("leaves other game days alone and frees the code", async () => {
    const keep = "20261221-MDYMCA";
    const gone = "20261222-MDYMCA";
    await seedGameDay(database.db, keep, 4);
    await seedGameDay(database.db, gone, 4);

    expect((await service.deleteGameDay({ code: gone })).ok).toBe(true);
    expect((await loadState.loadGameDayState(keep, null))?.gameDay.count).toBe(4);

    await seedGameDay(database.db, gone, 2);
    expect((await loadState.loadGameDayState(gone, null))?.gameDay.count).toBe(2);
  });

  it("reports a game day that doesn't exist (or was already deleted)", async () => {
    expect(await service.deleteGameDay({ code: "20261223-MDYMCA" })).toEqual({ ok: false, error: "game_day_not_found" });
  });
});
