import "server-only";
import { asc, eq, gte } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gameDays, locations } from "@/lib/db/schema";
import { mapsUrl } from "@/lib/game-day/public-state";
import { gameDayLink } from "./send";
import type { EmailGameDay } from "./templates";

/** The next upcoming game day as email data, for test emails (or a made-up one if none). */
export async function sampleEmailGameDay(): Promise<EmailGameDay> {
  const [next] = await db()
    .select({ code: gameDays.code, startsAt: gameDays.startsAt, name: locations.name, address: locations.address })
    .from(gameDays)
    .innerJoin(locations, eq(locations.id, gameDays.locationId))
    .where(gte(gameDays.startsAt, new Date()))
    .orderBy(asc(gameDays.startsAt))
    .limit(1);
  const name = next?.name ?? "M.D. Anderson YMCA";
  const address = next?.address ?? "705 Cavalcade St, Houston, TX 77009";
  return {
    startsAt: (next?.startsAt ?? new Date()).toISOString(),
    locationName: name,
    locationAddress: address,
    mapsUrl: mapsUrl(name, address),
    link: gameDayLink(next?.code ?? "20261104-MDYMCA"),
  };
}
