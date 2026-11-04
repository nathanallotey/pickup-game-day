/**
 * In-memory Postgres (PGlite) with the real migrations, for service tests.
 * Call `startTestDatabase()` in beforeAll, BEFORE the first service call, so
 * the app's db() connects here.
 */
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");

export type TestDatabase = { db: PGlite; stop: () => Promise<void> };

export async function startTestDatabase(): Promise<TestDatabase> {
  const db = await PGlite.create({ extensions: { citext } });
  await db.exec(`
    create role anon; create role authenticated;
    create schema extensions; create schema auth;
    create table auth.users (id uuid primary key);
    create publication supabase_realtime;
  `);
  const dir = join(root, "supabase", "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, file), "utf8"));
  }

  const port = 55000 + Math.floor(Math.random() * 4000);
  const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 2 });
  await server.start();
  process.env.DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${port}/postgres`;
  process.env.DB_POOL_MAX = "1";

  return {
    db,
    stop: async () => {
      await server.stop();
      await db.close();
    },
  };
}

/**
 * A game day at MDYMCA with `yes` players saying Yes one minute apart
 * (heights 70–81 in). The first `here` of them (default: all) have checked in,
 * in the order they said Yes.
 */
export async function seedGameDay(db: PGlite, code: string, yes: number, here = yes): Promise<void> {
  const date = `${code.slice(0, 4)}-${code.slice(4, 6)}-${code.slice(6, 8)}`;
  await db.query(
    `insert into game_days (code, location_id, local_date, starts_at, rsvp_closes_at)
     select $1, id, $2::date, ($2::date + time '18:30') at time zone 'America/Chicago',
            (($2::date - 1) + time '23:59') at time zone 'America/Chicago'
     from locations where code = 'MDYMCA'`,
    [code, date],
  );
  for (let n = 1; n <= yes; n++) {
    const phone = `+1713555${String(1000 + n).padStart(4, "0")}`;
    await db.query(
      `with p as (
         insert into players (first_name, last_name, phone_e164, height_in) values ($1, 'Test', $2, $3)
         on conflict (phone_e164) do update set first_name = excluded.first_name returning id
       )
       insert into line_entries (game_day_id, player_id, response, line_key, attendance, arrived_at, queue_key)
       select gd.id, p.id, 'yes', now() - interval '1 day' + $4 * interval '1 minute',
              case when $6 then 'present'::attendance_status else 'unknown'::attendance_status end,
              case when $6 then now() - interval '1 hour' + $4 * interval '1 minute' end,
              case when $6 then now() - interval '1 hour' + $4 * interval '1 minute' end
       from game_days gd, p where gd.code = $5`,
      [`P${n}`, phone, 70 + n, n, code, n <= here],
    );
  }
}
