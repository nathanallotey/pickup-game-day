import { describe, expect, it } from "vitest";
import { authErrorReason, authLandingRedirect } from "./auth-redirect";

const params = (query: string) => new URLSearchParams(query);

describe("sign-in landings outside /auth/callback", () => {
  it("a code on the home page (Supabase fell back to the Site URL) goes to /auth/callback", () => {
    expect(authLandingRedirect("/", params("code=abc123"))).toEqual({
      pathname: "/auth/callback",
      search: "?code=abc123&next=%2Fadmin",
    });
  });

  it("keeps a next path if Supabase passed it along", () => {
    expect(authLandingRedirect("/", params("code=abc&next=%2Fnew"))?.search).toBe("?code=abc&next=%2Fnew");
  });

  it("a token_hash link goes to /auth/confirm", () => {
    expect(authLandingRedirect("/", params("token_hash=th1&type=email"))).toEqual({
      pathname: "/auth/confirm",
      search: "?token_hash=th1&type=email&next=%2Fadmin",
    });
  });

  it("ignores token_hash with an unknown type", () => {
    expect(authLandingRedirect("/", params("token_hash=th1&type=nope"))).toBeNull();
  });

  it("an expired or used link shows Supabase's reason on /login", () => {
    const landing = authLandingRedirect(
      "/",
      params("error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"),
    );
    expect(landing).toEqual({
      pathname: "/login",
      search: "?error=link&reason=Email+link+is+invalid+or+has+expired",
    });
  });

  it("leaves normal pages, and the callback pages themselves, alone", () => {
    expect(authLandingRedirect("/", params(""))).toBeNull();
    expect(authLandingRedirect("/auth/callback", params("code=abc"))).toBeNull();
    expect(authLandingRedirect("/login", params("error=link"))).toBeNull();
  });
});

describe("authErrorReason", () => {
  it("turns + into spaces and caps the length", () => {
    expect(authErrorReason(params("error_description=Token+has+expired"))).toBe("Token has expired");
    expect(authErrorReason(params(`error_description=${"x".repeat(500)}`))?.length).toBe(160);
    expect(authErrorReason(params(""))).toBeNull();
  });
});
