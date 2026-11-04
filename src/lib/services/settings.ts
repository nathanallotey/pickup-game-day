import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { appSettings } from "@/lib/db/schema";
import { REDUCED_ROSTER_MIN, ROSTER_SIZE } from "@/lib/line/constants";

export type AppSettings = {
  playersCanCreateGames: boolean;
  rosterSize: number;
  reducedRosterMin: number;
};

export async function getSettings(): Promise<AppSettings> {
  const [row] = await db().select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
  return {
    playersCanCreateGames: row?.playersCanCreateGames ?? false,
    rosterSize: row?.rosterSize ?? ROSTER_SIZE,
    reducedRosterMin: row?.reducedRosterMin ?? REDUCED_ROSTER_MIN,
  };
}

export async function setPlayersCanCreateGames(enabled: boolean): Promise<void> {
  await db()
    .insert(appSettings)
    .values({ id: 1, playersCanCreateGames: enabled })
    .onConflictDoUpdate({ target: appSettings.id, set: { playersCanCreateGames: enabled } });
}
