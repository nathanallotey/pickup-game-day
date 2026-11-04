import { parsePhoneNumberFromString } from "libphonenumber-js/max";

/**
 * Normalize a US phone number typed any common way ("713-555-1234",
 * "(713) 555 1234", "+1 713 555 1234") to E.164 ("+17135551234").
 * Returns null for anything that isn't a valid US number.
 */
export function normalizeUsPhone(input: string): string | null {
  const phone = parsePhoneNumberFromString(input.trim(), "US");
  if (!phone || phone.country !== "US" || !phone.isValid()) return null;
  return phone.number;
}

/** Heuristic for the "been here before?" box: an @ means email, otherwise phone. */
export function looksLikeEmail(input: string): boolean {
  return input.includes("@");
}
