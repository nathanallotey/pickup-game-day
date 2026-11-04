import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { after } from "next/server";
import { Resend } from "resend";
import { db } from "@/lib/db/client";
import { emailLog, gameDays, locations, players } from "@/lib/db/schema";
import { appEnv, emailEnv } from "@/lib/env";
import { mapsUrl } from "@/lib/game-day/public-state";
import { renderEmail, type EmailGameDay, type RenderedEmail } from "./templates";

let client: Resend | undefined;
function resend(apiKey: string): Resend {
  client ??= new Resend(apiKey);
  return client;
}

/** Email settings, or null (with a warning) when Resend isn't configured yet. */
function emailSettings(): { apiKey: string; from: string } | null {
  try {
    const env = emailEnv();
    return { apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM };
  } catch {
    return null;
  }
}

export type SendResult = { ok: true; id: string } | { ok: false; error: string };

/** Send one email through Resend. The idempotency key makes a retried send a no-op. */
export async function sendEmail(to: string, email: RenderedEmail, idempotencyKey?: string): Promise<SendResult> {
  const settings = emailSettings();
  if (!settings) return { ok: false, error: "Email isn't set up: add RESEND_API_KEY (and EMAIL_FROM) to the environment." };
  const { data, error } = await resend(settings.apiKey).emails.send(
    { from: settings.from, to, subject: email.subject, html: email.html, text: email.text },
    idempotencyKey ? { idempotencyKey } : undefined,
  );
  if (error || !data) return { ok: false, error: error ? `${error.name}: ${error.message}` : "No response from Resend" };
  return { ok: true, id: data.id };
}

export function gameDayLink(code: string): string {
  return new URL(`/g/${code}`, appEnv().NEXT_PUBLIC_APP_URL).toString();
}

/**
 * Send queued emails (by email_log id). Called from `after()` once the line
 * change has committed. Only rows still "queued" are sent, and each send uses
 * the row id as Resend's idempotency key, so nothing goes out twice.
 * Without RESEND_API_KEY the rows stay queued (logged), ready to send later.
 */
export async function sendQueuedEmails(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  if (!emailSettings()) {
    console.warn(`[email] RESEND_API_KEY not set: ${ids.length} email(s) left queued.`);
    return;
  }

  const rows = await db()
    .select({
      id: emailLog.id,
      kind: emailLog.kind,
      payload: emailLog.payload,
      email: players.email,
      firstName: players.firstName,
      code: gameDays.code,
      startsAt: gameDays.startsAt,
      locationName: locations.name,
      locationAddress: locations.address,
    })
    .from(emailLog)
    .innerJoin(players, eq(players.id, emailLog.playerId))
    .innerJoin(gameDays, eq(gameDays.id, emailLog.gameDayId))
    .innerJoin(locations, eq(locations.id, gameDays.locationId))
    .where(and(inArray(emailLog.id, [...ids]), eq(emailLog.status, "queued")));

  for (const row of rows) {
    if (!row.email) {
      await db().update(emailLog).set({ status: "failed", error: "Player has no email" }).where(eq(emailLog.id, row.id));
      continue;
    }
    const gameDay: EmailGameDay = {
      startsAt: row.startsAt.toISOString(),
      locationName: row.locationName,
      locationAddress: row.locationAddress,
      mapsUrl: mapsUrl(row.locationName, row.locationAddress),
      link: gameDayLink(row.code),
    };
    const rendered = renderEmail(row.kind, { firstName: row.firstName, gameDay, details: row.payload });
    try {
      const result = await sendEmail(row.email, rendered, `pickup-email-${row.id}`);
      await db()
        .update(emailLog)
        .set(result.ok ? { status: "sent", resendId: result.id, error: null } : { status: "failed", error: result.error })
        .where(eq(emailLog.id, row.id));
      if (!result.ok) console.error(`[email] ${row.kind} ${row.id} failed: ${result.error}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await db().update(emailLog).set({ status: "failed", error: message }).where(eq(emailLog.id, row.id));
      console.error(`[email] ${row.kind} ${row.id} threw: ${message}`);
    }
  }
}

/** After a line change commits, send the emails it queued without slowing down the tap. */
export function sendAfter(result: { ok: true; value: { queuedEmailIds: string[] } } | { ok: false }): void {
  if (!result.ok || result.value.queuedEmailIds.length === 0) return;
  const ids = result.value.queuedEmailIds;
  after(() => sendQueuedEmails(ids));
}
