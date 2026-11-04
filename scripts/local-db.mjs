// Local stand-in for Supabase Postgres, for development without a Supabase project.
// In-memory PGlite: every start applies supabase/migrations/*.sql and scripts/dev-seed.sql fresh.
//
//   npm run db:local          # terminal 1 (add -- --empty to skip the seed)
//   npm run dev:local         # terminal 2: the app, pointed at this database
//
// Realtime and Auth are not emulated; the page falls back to polling.
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const port = Number(process.env.LOCAL_DB_PORT ?? 54329);
const root = new URL("..", import.meta.url).pathname;
const migrationsDir = join(root, "supabase", "migrations");

const db = await PGlite.create({ extensions: { citext } });

// Bits Supabase provides that the migrations depend on.
await db.exec(`
  create role anon; create role authenticated;
  create schema extensions; create schema auth;
  create table auth.users (id uuid primary key);
  create publication supabase_realtime;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`);

for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
  await db.exec(readFileSync(join(migrationsDir, file), "utf8"));
  console.log(`applied ${file}`);
}

if (!process.argv.includes("--empty")) {
  await db.exec(readFileSync(join(root, "scripts", "dev-seed.sql"), "utf8"));
  const { rows } = await db.query(
    `select gd.code, count(le.*) filter (where le.response = 'yes') as yes
     from game_days gd left join line_entries le on le.game_day_id = gd.id
     group by gd.code order by gd.code`,
  );
  for (const row of rows) console.log(`seeded ${row.code} (${row.yes} Yes)  → http://localhost:3000/g/${row.code}`);
}

// PGlite is one session; the server multiplexes clients onto it. The app uses a single
// connection (DB_POOL_MAX=1); the spare slots are for ad-hoc scripts and psql.
const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 4 });
await server.start();
console.log(`Local Postgres on postgres://postgres:postgres@127.0.0.1:${port}/postgres`);

const stop = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
