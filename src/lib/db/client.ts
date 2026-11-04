import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { dbEnv } from "@/lib/env";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// Reuse one pool across hot reloads in dev and across invocations on a warm Vercel function.
const globalForDb = globalThis as unknown as { pickupDb?: Db };

export function db(): Db {
  if (globalForDb.pickupDb) return globalForDb.pickupDb;
  const env = dbEnv();
  const client = postgres(env.DATABASE_URL, {
    // Supabase's transaction pooler doesn't support prepared statements.
    prepare: false,
    max: env.DB_POOL_MAX,
  });
  globalForDb.pickupDb = drizzle(client, { schema });
  return globalForDb.pickupDb;
}
