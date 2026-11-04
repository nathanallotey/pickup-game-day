import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed "remember this device" token: `<playerId>.<hmac>`.
 * Pure (no cookies) so it can be unit-tested; src/lib/identity.ts wraps it.
 */
function sign(playerId: string, secret: string): string {
  return createHmac("sha256", secret).update(`player:${playerId}`).digest("base64url");
}

export function createDeviceToken(playerId: string, secret: string): string {
  return `${playerId}.${sign(playerId, secret)}`;
}

/** Returns the player id if the token is genuine, otherwise null. */
export function verifyDeviceToken(token: string | undefined, secret: string): string | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const playerId = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(playerId, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return playerId;
}
