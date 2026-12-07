"use server";

import { z } from "zod";
import { getCreator } from "@/lib/auth";
import { appEnv } from "@/lib/env";
import { DEFAULT_TEAM_SIZE } from "@/lib/line/constants";
import {
  MAX_GAME_DAYS_PER_BATCH,
  MAX_WEEKS,
  houstonToday,
  isValidLocalDate,
  isValidTime,
  planDates,
} from "@/lib/schedule/plan";
import { createGameDays, type CreateGameDaysError } from "@/lib/services/schedule";

const createSchema = z.object({
  startDate: z.string().refine(isValidLocalDate, "Pick a date"),
  startTime: z.string().refine(isValidTime, "Pick a start time"),
  recurring: z
    .object({
      weekdays: z.array(z.number().int().min(1).max(7)).min(1, "Pick at least one day").max(7),
      weeks: z.coerce.number().int("Whole weeks only").min(1, "At least 1 week").max(MAX_WEEKS, `At most ${MAX_WEEKS} weeks`),
    })
    .nullable(),
  location: z.record(z.string(), z.unknown()),
  teamSize: z.union([z.literal(3), z.literal(4), z.literal(5)], "Pick 3 on 3, 4 on 4 or 5 on 5").default(DEFAULT_TEAM_SIZE),
  isPublic: z.boolean().default(false),
});

// Validated separately from the union so each field gets its own message.
const existingLocationSchema = z.object({ locationId: z.uuid("Pick a location") });
const newLocationSchema = z.object({
  newLocation: z.object({
    name: z.string().trim().min(1, "Enter the place name").max(100),
    address: z.string().trim().min(1, "Enter the address").max(200),
    code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{2,10}$/, "2–10 letters or numbers, like MDYMCA")
      .transform((code) => code.toUpperCase()),
  }),
});

function collectErrors(error: z.ZodError, into: Record<string, string>, prefix = ""): void {
  for (const issue of error.issues) {
    const key = prefix + issue.path.filter((part) => typeof part === "string").join(".");
    into[key] ??= issue.message;
  }
}

export type CreateResult =
  | { ok: true; created: { code: string; url: string; startsAt: string }[] }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

const errorMessages: Record<CreateGameDaysError, string> = {
  no_dates: "Those weekdays don't fall in that range. Pick other days or more weeks.",
  in_the_past: "That start time has already passed.",
  location_not_found: "That location no longer exists. Pick another.",
  location_code_taken: "That location code is already used. Pick it from the list or use another code.",
};

export async function createGameDaysAction(input: unknown): Promise<CreateResult> {
  const creator = await getCreator();
  if (!creator) return { ok: false, error: "You don't have permission to create game days." };

  const fieldErrors: Record<string, string> = {};
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) collectErrors(parsed.error, fieldErrors);
  // Check the location even when other fields failed, so every message shows at once.
  const rawLocationInput = typeof input === "object" && input !== null ? (input as { location?: unknown }).location : undefined;
  const rawLocation = typeof rawLocationInput === "object" && rawLocationInput !== null ? rawLocationInput : {};
  const location =
    "newLocation" in rawLocation ? newLocationSchema.safeParse(rawLocation) : existingLocationSchema.safeParse(rawLocation);
  if (!location.success) collectErrors(location.error, fieldErrors);
  if (!parsed.success || !location.success) {
    return { ok: false, error: "Check the highlighted fields.", fieldErrors };
  }
  const data = { ...parsed.data, location: location.data };
  const now = new Date();

  if (data.startDate < houstonToday(now)) {
    return { ok: false, error: "Pick today or a later date.", fieldErrors: { startDate: "That date has passed" } };
  }
  const dates = planDates({ startDate: data.startDate, recurring: data.recurring });
  if (dates.length > MAX_GAME_DAYS_PER_BATCH) {
    return { ok: false, error: `That's ${dates.length} game days. Create at most ${MAX_GAME_DAYS_PER_BATCH} at a time.` };
  }

  const result = await createGameDays({ ...data, creator, now });
  if (!result.ok) return { ok: false, error: errorMessages[result.error] };

  const base = appEnv().NEXT_PUBLIC_APP_URL;
  return {
    ok: true,
    created: result.value.map((game) => ({
      code: game.code,
      url: new URL(`/g/${game.code}`, base).toString(),
      startsAt: game.startsAt.toISOString(),
    })),
  };
}
