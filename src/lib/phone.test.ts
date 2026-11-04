import { describe, expect, it } from "vitest";
import { looksLikeEmail, normalizeUsPhone } from "./phone";

describe("normalizeUsPhone", () => {
  it.each([
    ["713-555-1234", "+17135551234"],
    ["(713) 555 1234", "+17135551234"],
    ["7135551234", "+17135551234"],
    ["+1 713 555 1234", "+17135551234"],
    ["1 (832) 555-0199", "+18325550199"],
  ])("accepts %s", (input, expected) => {
    expect(normalizeUsPhone(input)).toBe(expected);
  });

  it.each([
    ["555-1234"], // too short
    ["+44 7700 900123"], // UK
    ["+1 604 555 0123"], // Canada shares +1 but isn't US
    ["123-456-7890"], // area code can't start with 1
    ["not a phone"],
  ])("rejects %s", (input) => {
    expect(normalizeUsPhone(input)).toBeNull();
  });
});

describe("looksLikeEmail", () => {
  it("tells emails from phones", () => {
    expect(looksLikeEmail("nate@example.com")).toBe(true);
    expect(looksLikeEmail("713-555-1234")).toBe(false);
  });
});
