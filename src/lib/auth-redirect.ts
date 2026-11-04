/**
 * Supabase sometimes lands a magic-link click somewhere other than
 * /auth/callback: if the redirect URL isn't on Supabase's allow list it
 * falls back to the Site URL (the home page), and when a link is expired or
 * already used it adds error parameters. This decides where such a landing
 * should go. Pure, so it can be tested.
 */
export type AuthLanding = { pathname: string; search: string } | null;

const SAFE_TYPES = new Set(["email", "magiclink", "signup", "invite", "recovery", "email_change"]);

/** Error text from Supabase's error_description, trimmed to something safe to show. */
export function authErrorReason(params: URLSearchParams): string | null {
  const description = params.get("error_description") ?? params.get("error");
  if (!description) return null;
  return description.replace(/\+/g, " ").slice(0, 160);
}

/** Where a sign-in landing on `pathname` with these params should be sent, or null to leave it alone. */
export function authLandingRedirect(pathname: string, params: URLSearchParams): AuthLanding {
  const next = params.get("next") ?? "/admin";
  const out = new URLSearchParams();

  const code = params.get("code");
  if (code && pathname !== "/auth/callback") {
    out.set("code", code);
    out.set("next", next);
    return { pathname: "/auth/callback", search: `?${out}` };
  }

  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  if (tokenHash && type && SAFE_TYPES.has(type) && pathname !== "/auth/confirm") {
    out.set("token_hash", tokenHash);
    out.set("type", type);
    out.set("next", next);
    return { pathname: "/auth/confirm", search: `?${out}` };
  }

  // Supabase uses error / error_code / error_description; our own /login uses ?error=link.
  if (pathname !== "/login" && (params.has("error_code") || params.has("error_description"))) {
    out.set("error", "link");
    const reason = authErrorReason(params);
    if (reason) out.set("reason", reason);
    return { pathname: "/login", search: `?${out}` };
  }

  return null;
}
