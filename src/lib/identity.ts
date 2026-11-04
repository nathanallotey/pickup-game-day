import "server-only";
import { cookies } from "next/headers";
import { createDeviceToken, verifyDeviceToken } from "./device-token";
import { appEnv } from "./env";

const COOKIE_NAME = "pgd_player";
/** Browsers cap cookie lifetime at ~400 days. */
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

/** The player this device belongs to, or null. Does not check the player still exists. */
export async function getDevicePlayerId(): Promise<string | null> {
  const store = await cookies();
  return verifyDeviceToken(store.get(COOKIE_NAME)?.value, appEnv().DEVICE_COOKIE_SECRET);
}

/** Remember this device as `playerId`. Call only from Server Actions or Route Handlers. */
export async function rememberDevice(playerId: string): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, createDeviceToken(playerId, appEnv().DEVICE_COOKIE_SECRET), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function forgetDevice(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
