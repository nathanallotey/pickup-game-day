"use server";

import { z } from "zod";
import { loadGameDayState } from "@/lib/game-day/load-state";
import type { GameDayState } from "@/lib/game-day/public-state";
import { forgetDevice, getDevicePlayerId, rememberDevice } from "@/lib/identity";
import { findReturningPlayer, getPlayerSummary, signUpPlayer } from "@/lib/services/players";
import { bringGuest, dropGuest, respond, type RsvpServiceError } from "@/lib/services/rsvp";
import { checkIn, type ArrivalError } from "@/lib/services/arrival";
import { sendAfter } from "@/lib/email/send";
import { guestSchema, returningSchema, signUpSchema } from "@/lib/validation/player";

export type ActionResult =
  | { ok: true; state: GameDayState; notice?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string>; state?: GameDayState };

const codeSchema = z.string().trim().min(10).max(40);

const rsvpMessages: Record<RsvpServiceError, string> = {
  rsvp_closed: "RSVPs for this game closed 30 minutes before the start time.",
  game_day_closed: "This game day is over or was canceled.",
  game_day_not_found: "We couldn't find that game day.",
  guest_limit: "You can bring one +1.",
  host_not_on_line: "Tap I'm In first, then add your +1.",
  not_on_line: "Tap I'm In first, then add your +1.",
  guest_cannot_bring_guest: "Guests can't bring guests.",
  unknown_entry: "Something changed. Refresh and try again.",
};

function fieldErrors(error: z.ZodError): Record<string, string> {
  const flat = z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
  return Object.fromEntries(
    Object.entries(flat).flatMap(([key, messages]) => (messages?.[0] ? [[key, messages[0]]] : [])),
  );
}

async function stateFor(code: string, playerId: string | null): Promise<GameDayState> {
  const state = await loadGameDayState(code, playerId);
  if (!state) throw new Error(`Game day ${code} disappeared`);
  return state;
}

/** The player this device remembers, if they still exist. */
async function currentPlayerId(): Promise<string | null> {
  const id = await getDevicePlayerId();
  if (!id) return null;
  return (await getPlayerSummary(id)) ? id : null;
}

const notSignedIn: ActionResult = { ok: false, error: "Tell us who you are first." };

/** I'm In / I'm Out for a player this device already knows. */
export async function setResponse(rawCode: string, rawResponse: "yes" | "no"): Promise<ActionResult> {
  const code = codeSchema.parse(rawCode);
  const response = z.enum(["yes", "no"]).parse(rawResponse);
  const playerId = await currentPlayerId();
  if (!playerId) return notSignedIn;

  const result = await respond({ code, playerId, response, now: new Date() });
  sendAfter(result);
  if (!result.ok) return { ok: false, error: rsvpMessages[result.error], state: await stateFor(code, playerId) };
  return { ok: true, state: await stateFor(code, playerId) };
}

const joinSchema = z.object({
  profile: z.unknown(),
  guest: z.object({ firstName: z.string(), lastName: z.string() }).nullable(),
});

/** First-timer: sign up, remember this device, and say I'm In (plus an optional +1) in one tap. */
export async function signUpAndJoin(rawCode: string, input: unknown): Promise<ActionResult> {
  const code = codeSchema.parse(rawCode);
  const { profile: rawProfile, guest: rawGuest } = joinSchema.parse(input);

  const profile = signUpSchema.safeParse(rawProfile);
  const guest = rawGuest ? guestSchema.safeParse(rawGuest) : null;
  if (!profile.success || (guest && !guest.success)) {
    const errors = {
      ...(profile.success ? {} : fieldErrors(profile.error)),
      ...(guest && !guest.success
        ? Object.fromEntries(Object.entries(fieldErrors(guest.error)).map(([k, v]) => [`guest.${k}`, v]))
        : {}),
    };
    return { ok: false, error: "Check the highlighted fields.", fieldErrors: errors };
  }

  const signedUp = await signUpPlayer(profile.data);
  if (!signedUp.ok) {
    return {
      ok: false,
      error: "That email is already used by a player with a different phone number.",
      fieldErrors: { email: "Already registered. Try “Been here before?” instead." },
    };
  }
  const { player, returning } = signedUp.value;
  await rememberDevice(player.id);

  const now = new Date();
  const joined = await respond({ code, playerId: player.id, response: "yes", now });
  sendAfter(joined);
  if (!joined.ok) return { ok: false, error: rsvpMessages[joined.error], state: await stateFor(code, player.id) };

  if (guest?.success) {
    const added = await bringGuest({ code, playerId: player.id, ...guest.data, now });
    sendAfter(added);
    if (!added.ok) return { ok: false, error: rsvpMessages[added.error], state: await stateFor(code, player.id) };
  }

  return {
    ok: true,
    state: await stateFor(code, player.id),
    notice: returning ? `Welcome back, ${player.firstName}. We found you by your phone number.` : undefined,
  };
}

/** "Been here before?": find the player by phone or email and remember this device. Doesn't RSVP. */
export async function identifyReturning(rawCode: string, input: unknown): Promise<ActionResult> {
  const code = codeSchema.parse(rawCode);
  const parsed = returningSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted field.", fieldErrors: fieldErrors(parsed.error) };

  const player = await findReturningPlayer(parsed.data.phoneOrEmail);
  if (!player) {
    return {
      ok: false,
      error: "We couldn't find you.",
      fieldErrors: { phoneOrEmail: "No player with that phone or email. Check it, or sign up as new." },
    };
  }
  await rememberDevice(player.id);
  return { ok: true, state: await stateFor(code, player.id), notice: `Welcome back, ${player.firstName}.` };
}

export async function addPlusOne(rawCode: string, input: unknown): Promise<ActionResult> {
  const code = codeSchema.parse(rawCode);
  const playerId = await currentPlayerId();
  if (!playerId) return notSignedIn;
  const parsed = guestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Enter your guest's first and last name.", fieldErrors: fieldErrors(parsed.error) };
  }
  const result = await bringGuest({ code, playerId, ...parsed.data, now: new Date() });
  sendAfter(result);
  if (!result.ok) return { ok: false, error: rsvpMessages[result.error], state: await stateFor(code, playerId) };
  return { ok: true, state: await stateFor(code, playerId) };
}

export async function removePlusOne(rawCode: string): Promise<ActionResult> {
  const code = codeSchema.parse(rawCode);
  const playerId = await currentPlayerId();
  if (!playerId) return notSignedIn;
  const result = await dropGuest({ code, playerId, now: new Date() });
  sendAfter(result);
  if (!result.ok) return { ok: false, error: rsvpMessages[result.error], state: await stateFor(code, playerId) };
  return { ok: true, state: await stateFor(code, playerId) };
}

/** "Not you?": forget this device. */
export async function forgetThisDevice(rawCode: string): Promise<ActionResult> {
  const code = codeSchema.parse(rawCode);
  await forgetDevice();
  return { ok: true, state: await stateFor(code, null) };
}

const arrivalMessages: Record<ArrivalError, string> = {
  game_day_not_found: "We couldn't find that game day.",
  game_day_closed: "This game day is over or was canceled.",
  check_in_closed: "Check-in opens 2 hours before tip-off.",
  not_on_line: "Tap I'm In first. If RSVPs are closed, ask an admin to add you.",
  no_guest: "You don't have a +1 on the line.",
  unknown_entry: "Something changed. Refresh and try again.",
  already_on_line: "You're already on the line.",
};

/** "I'm here" at the gym, for the player or their +1. Arrival order sets the playing order. */
export async function imHere(rawCode: string, rawWho: "self" | "guest"): Promise<ActionResult> {
  const code = codeSchema.parse(rawCode);
  const who = z.enum(["self", "guest"]).parse(rawWho);
  const playerId = await currentPlayerId();
  if (!playerId) return notSignedIn;
  const result = await checkIn({ code, playerId, who, now: new Date() });
  if (!result.ok) return { ok: false, error: arrivalMessages[result.error], state: await stateFor(code, playerId) };
  return { ok: true, state: await stateFor(code, playerId) };
}
