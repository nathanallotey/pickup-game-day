import "server-only";
import { eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { db } from "@/lib/db/client";
import { admins, players } from "@/lib/db/schema";
import { appEnv, devSignedInEmail, isSupabaseAuthConfigured } from "@/lib/env";
import { getSettings } from "@/lib/services/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Data access layer for sign-in. Every admin page AND every admin Server Action
 * must call `requireAdmin()` / `getAdminSession()` itself: actions are public
 * endpoints, and src/proxy.ts only does an optimistic redirect.
 */

export type SignedIn = { userId: string | null; email: string };

/** Who is signed in via magic link (or the local-dev stand-in), or null. */
export async function getSignedIn(): Promise<SignedIn | null> {
  await connection(); // always per request, even when no auth cookie is read
  if (isSupabaseAuthConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser(); // verifies the token with Supabase
    if (data.user?.email) return { userId: data.user.id, email: data.user.email.toLowerCase() };
  }
  const devEmail = devSignedInEmail();
  return devEmail ? { userId: null, email: devEmail } : null;
}

/** Owners from ADMIN_EMAILS, plus co-admins added to the admins table. */
export async function isAdminEmail(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (appEnv().ADMIN_EMAILS.includes(normalized)) return true;
  const [row] = await db().select({ id: admins.id }).from(admins).where(eq(admins.email, normalized)).limit(1);
  return Boolean(row);
}

export type AdminSession = { adminId: string; email: string; isOwner: boolean };

export async function getAdminSession(): Promise<AdminSession | null> {
  const signedIn = await getSignedIn();
  return signedIn ? adminSessionFor(signedIn) : null;
}

/** The admin session for a known signed-in user (e.g. right after a password sign-in), or null. */
export async function adminSessionFor(signedIn: SignedIn): Promise<AdminSession | null> {
  if (!(await isAdminEmail(signedIn.email))) return null;

  const isOwner = appEnv().ADMIN_EMAILS.includes(signedIn.email);
  // Keep an admins row for every admin (owners too) so created_by_admin_id has something to point at.
  const [row] = await db()
    .insert(admins)
    .values({ email: signedIn.email, userId: signedIn.userId, isOwner })
    .onConflictDoUpdate({
      target: admins.email,
      set: {
        userId: sql`coalesce(excluded.user_id, ${admins.userId})`,
        isOwner: sql`${admins.isOwner} or excluded.is_owner`,
      },
    })
    .returning({ id: admins.id, isOwner: admins.isOwner });
  return { adminId: row.id, email: signedIn.email, isOwner: row.isOwner };
}

/** For admin pages: the admin, or a redirect to sign in. */
export async function requireAdmin(nextPath: string): Promise<AdminSession> {
  const admin = await getAdminSession();
  if (!admin) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return admin;
}

/** A registered player (by email) allowed to create game days while the setting is on. */
export async function getPlayerCreator(): Promise<{ playerId: string; firstName: string } | null> {
  const signedIn = await getSignedIn();
  return signedIn ? playerCreatorFor(signedIn) : null;
}

async function playerCreatorFor(signedIn: SignedIn): Promise<{ playerId: string; firstName: string } | null> {  if (!(await getSettings()).playersCanCreateGames) return null;
  const [player] = await db()
    .select({ id: players.id, firstName: players.firstName, authUserId: players.authUserId })
    .from(players)
    .where(eq(players.email, signedIn.email))
    .limit(1);
  if (!player) return null;
  if (signedIn.userId && player.authUserId !== signedIn.userId) {
    await db().update(players).set({ authUserId: signedIn.userId }).where(eq(players.id, player.id));
  }
  return { playerId: player.id, firstName: player.firstName };
}

export type Creator =
  | { kind: "admin"; adminId: string; email: string }
  | { kind: "player"; playerId: string; firstName: string };

/** Who may create game days right now: any admin, or a signed-in player when the setting is on. */
export async function getCreator(): Promise<Creator | null> {
  const signedIn = await getSignedIn();
  return signedIn ? creatorFor(signedIn) : null;
}

/** Same as getCreator, for a user we already know is signed in. */
export async function creatorFor(signedIn: SignedIn): Promise<Creator | null> {
  const admin = await adminSessionFor(signedIn);
  if (admin) return { kind: "admin", adminId: admin.adminId, email: admin.email };
  const player = await playerCreatorFor(signedIn);
  return player ? { kind: "player", ...player } : null;
}

/** Can this email ask for a magic link? Admins always; registered players only while the setting is on. */
export async function mayRequestMagicLink(email: string): Promise<boolean> {
  if (await isAdminEmail(email)) return true;
  if (!(await getSettings()).playersCanCreateGames) return false;
  const [player] = await db().select({ id: players.id }).from(players).where(eq(players.email, email)).limit(1);
  return Boolean(player);
}

/** Only allow same-site relative redirects after sign-in. */
export function safeNextPath(next: string | null | undefined, fallback = "/admin"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
