import type { NextRequest } from "next/server";
import { landAfterSignIn, linkFailed } from "@/lib/auth-landing";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Magic link landing for Supabase's default email template (PKCE `?code=`).
 * Must be opened in the same browser that requested the link.
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return linkFailed();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return linkFailed();
  return landAfterSignIn(request.nextUrl.searchParams.get("next"));
}
