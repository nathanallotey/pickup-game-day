import { describe, expect, it } from "vitest";
import { createDeviceToken, verifyDeviceToken } from "./device-token";

const secret = "test-secret-that-is-at-least-32-characters";
const id = "6f1c2c1e-2b8a-4c1e-9a43-0d2b7f1d9e10";

describe("device token", () => {
  it("round-trips a player id", () => {
    expect(verifyDeviceToken(createDeviceToken(id, secret), secret)).toBe(id);
  });

  it("rejects a token signed with another secret", () => {
    expect(verifyDeviceToken(createDeviceToken(id, `${secret}-other`), secret)).toBeNull();
  });

  it("rejects a token whose player id was swapped", () => {
    const [, signature] = createDeviceToken(id, secret).split(".");
    expect(verifyDeviceToken(`someone-else.${signature}`, secret)).toBeNull();
  });

  it("rejects missing or malformed tokens", () => {
    expect(verifyDeviceToken(undefined, secret)).toBeNull();
    expect(verifyDeviceToken("", secret)).toBeNull();
    expect(verifyDeviceToken("no-signature", secret)).toBeNull();
    expect(verifyDeviceToken(".abc", secret)).toBeNull();
  });
});
