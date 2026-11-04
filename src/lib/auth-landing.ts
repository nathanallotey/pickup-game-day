import "server-only";
import { NextResponse } from "next/server";
import { getCreator, safeNextPath } from "@/lib/auth";
import { appEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * After a magic link signs someone in: send admins to `next` (default /admin),
 * players allowed to create game days to /new, and sign out anyone else.
 */
export async function landAfterSignIn(nextParam: string | null): Promise<NextResponse> {
  const base = appEnv().NEXT_PUBLIC_APP_URL;
  const creator = await getCreator();
  if (!creator) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/login?error=not_allowed", base));
  }
  const fallback = creator.kind === "admin" ? "/admin" : "/new";
  let next = safeNextPath(nextParam, fallback);
  if (creator.kind === "player" && next.startsWith("/admin")) next = "/new";
  return NextResponse.redirect(new URL(next, base));
}

export function linkFailed(): NextResponse {
  return NextResponse.redirect(new URL("/login?error=link", appEnv().NEXT_PUBLIC_APP_URL));
}
