import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { players } from "@/lib/db/schema";
import type { Result } from "@/lib/line/types";
import { looksLikeEmail, normalizeUsPhone } from "@/lib/phone";
import type { PlayerProfile } from "@/lib/validation/player";

/** Only what the app needs to greet someone. Never phone, email, or age. */
export type PlayerSummary = { id: string; firstName: string; lastName: string };

const summaryColumns = { id: players.id, firstName: players.firstName, lastName: players.lastName };

export async function getPlayerSummary(id: string): Promise<PlayerSummary | null> {
  const [player] = await db().select(summaryColumns).from(players).where(eq(players.id, id)).limit(1);
  return player ?? null;
}

/** "Been here before?" lookup by phone number or email. */
export async function findReturningPlayer(phoneOrEmail: string): Promise<PlayerSummary | null> {
  const input = phoneOrEmail.trim();
  if (looksLikeEmail(input)) {
    const [player] = await db()
      .select(summaryColumns)
      .from(players)
      .where(eq(players.email, input.toLowerCase()))
      .limit(1);
    return player ?? null;
  }
  const phone = normalizeUsPhone(input);
  if (!phone) return null;
  const [player] = await db().select(summaryColumns).from(players).where(eq(players.phoneE164, phone)).limit(1);
  return player ?? null;
}

export type SignUpError = "email_in_use";

/**
 * Sign up a first-timer. If the phone number is already registered, that's a
 * returning player: use their existing record and don't overwrite it.
 */
export async function signUpPlayer(
  profile: PlayerProfile,
): Promise<Result<{ player: PlayerSummary; returning: boolean }, SignUpError>> {
  const byPhone = await findReturningPlayer(profile.phoneE164);
  if (byPhone) return { ok: true, value: { player: byPhone, returning: true } };

  if (profile.email) {
    const byEmail = await findReturningPlayer(profile.email);
    if (byEmail) return { ok: false, error: "email_in_use" };
  }

  try {
    const [player] = await db()
      .insert(players)
      .values({
        firstName: profile.firstName,
        lastName: profile.lastName,
        phoneE164: profile.phoneE164,
        email: profile.email ?? null,
        heightIn: profile.heightIn ?? null,
        weightLb: profile.weightLb ?? null,
        age: profile.age ?? null,
        birthMonth: profile.birthMonth ?? null,
        birthYear: profile.birthYear ?? null,
      })
      .returning(summaryColumns);
    return { ok: true, value: { player, returning: false } };
  } catch (error) {
    // Two taps raced on the same phone number: the other one won, so use it.
    if (isUniqueViolation(error)) {
      const existing = await findReturningPlayer(profile.phoneE164);
      if (existing) return { ok: true, value: { player: existing, returning: true } };
      return { ok: false, error: "email_in_use" };
    }
    throw error;
  }
}

function isUniqueViolation(error: unknown): boolean {
  const cause = error instanceof Error && "cause" in error ? error.cause : error;
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23505";
}
