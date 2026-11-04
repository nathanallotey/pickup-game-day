import type { NextRequest } from "next/server";
import { loadGameDayState } from "@/lib/game-day/load-state";
import { getDevicePlayerId } from "@/lib/identity";

/** Fresh public state for one game day. Phones refetch this when Realtime says something changed. */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/g/[code]/state">) {
  const { code } = await ctx.params;
  const state = await loadGameDayState(code, await getDevicePlayerId());
  if (!state) return Response.json({ error: "Game day not found" }, { status: 404 });
  return Response.json(state, { headers: { "Cache-Control": "no-store" } });
}
