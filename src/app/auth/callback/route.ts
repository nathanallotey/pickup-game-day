import type { NextRequest } from "next/server";
import { landAfterSignIn, linkFailed } from "@/lib/auth-landing";
import { authErrorReason } from "@/lib/auth-redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Magic link landing for Supabase's default email template (PKCE `?code=`).
 * Must be opened in the same browser that requested the link.
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return linkFailed(authErrorReason(request.nextUrl.searchParams));
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    // Most often: the link was opened in a different browser (or on a different web address)
    // than the one that asked for it, so this browser doesn't hold the sign-in verifier.
    console.warn("[auth] code exchange failed", { status: error.status, code: error.code, message: error.message });
    return linkFailed(
      error.code === "flow_state_not_found" || /code verifier/i.test(error.message)
        ? "Open the link in the same browser where you asked for it, or ask for a new link."
        : error.message,
    );
  }
  return landAfterSignIn(request.nextUrl.searchParams.get("next"));
}
