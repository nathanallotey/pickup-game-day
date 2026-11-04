import type { EmailOtpType } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { landAfterSignIn, linkFailed } from "@/lib/auth-landing";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const otpTypes = new Set<EmailOtpType>(["email", "magiclink", "signup", "invite", "recovery", "email_change"]);

/**
 * Magic link landing for a customized email template that links to
 * /auth/confirm?token_hash={{ .TokenHash }}&type=email. Works even if the
 * link is opened in a different browser than the one that asked for it.
 */
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type") as EmailOtpType | null;
  if (!tokenHash || !type || !otpTypes.has(type)) return linkFailed();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) {
    console.warn("[auth] token verification failed", { status: error.status, code: error.code, message: error.message });
    return linkFailed(error.message);
  }
  return landAfterSignIn(request.nextUrl.searchParams.get("next"));
}
