"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { mayRequestMagicLink, safeNextPath } from "@/lib/auth";
import { appEnv, isSupabaseAuthConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type LoginState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; message: string; email?: string };

const emailSchema = z.email("Enter a valid email").max(254);

/**
 * Send a magic link. To avoid revealing who's an admin, the reply is the same
 * whether or not the email is allowed; only allowed emails actually get a link.
 */
export async function requestMagicLink(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = emailSchema.safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!parsed.success) return { status: "error", message: "Enter a valid email." };
  const email = parsed.data;
  const next = safeNextPath(String(formData.get("next") ?? ""), "/admin");

  if (!isSupabaseAuthConfigured()) {
    return { status: "error", email, message: "Sign-in isn't set up yet: add the Supabase keys to the environment." };
  }

  if (await mayRequestMagicLink(email)) {
    const supabase = await createSupabaseServerClient();
    const callback = new URL("/auth/callback", appEnv().NEXT_PUBLIC_APP_URL);
    callback.searchParams.set("next", next);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: callback.toString(), shouldCreateUser: true },
    });
    if (error) {
      console.error("Magic link failed", { status: error.status, code: error.code, message: error.message });
      return {
        status: "error",
        email,
        message:
          error.status === 429
            ? "Too many sign-in emails just now. Wait a minute and try again."
            : "We couldn't send the link. Try again in a minute.",
      };
    }
  }
  return { status: "sent", email };
}

export async function signOut(): Promise<void> {
  if (isSupabaseAuthConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect("/login?signed_out=1");
}
