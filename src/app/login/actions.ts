"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { creatorFor, mayRequestMagicLink, safeNextPath } from "@/lib/auth";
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

export type PasswordLoginState = { status: "idle" } | { status: "error"; message: string; email?: string };

const passwordLoginSchema = z.object({
  email: z.email("Enter a valid email").max(254),
  password: z.string().min(1, "Enter your password").max(200),
});

/**
 * Admin sign-in with email + password (Supabase Auth). No emails or links
 * involved. Accounts are created with `npm run admin:password`. Only admins
 * (and, while the setting is on, registered players) are let in; anyone else
 * is signed straight back out.
 */
export async function signInWithPassword(_previous: PasswordLoginState, formData: FormData): Promise<PasswordLoginState> {
  const parsed = passwordLoginSchema.safeParse({
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    password: String(formData.get("password") ?? ""),
  });
  const email = String(formData.get("email") ?? "").trim();
  if (!parsed.success) return { status: "error", email, message: parsed.error.issues[0]?.message ?? "Check your email and password." };
  if (!isSupabaseAuthConfigured()) {
    return { status: "error", email, message: "Sign-in isn't set up yet: add the Supabase keys to the environment." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user?.email) {
    if (error) console.warn("[auth] password sign-in failed", { status: error.status, code: error.code });
    return {
      status: "error",
      email,
      message:
        error?.status === 429
          ? "Too many attempts. Wait a minute and try again."
          : error?.code === "email_not_confirmed"
            ? "This account isn't set up yet. Run npm run admin:password to finish setting it up."
            : "Email or password is incorrect.",
    };
  }

  const creator = await creatorFor({ userId: data.user.id, email: data.user.email.toLowerCase() });
  if (!creator) {
    await supabase.auth.signOut();
    return { status: "error", email, message: "This account can't sign in here." };
  }
  const fallback = creator.kind === "admin" ? "/admin" : "/new";
  let next = safeNextPath(String(formData.get("next") ?? ""), fallback);
  if (creator.kind === "player" && next.startsWith("/admin")) next = "/new";
  redirect(next);
}

const changePasswordSchema = z
  .object({
    password: z.string().min(10, "Use at least 10 characters").max(200),
    confirm: z.string(),
  })
  .refine((value) => value.password === value.confirm, { message: "The two passwords don't match", path: ["confirm"] });

/** Signed-in admin changes their own password (Admin → Settings). */
export async function changePassword(
  _previous: { status: "idle" | "done" | "error"; message?: string },
  formData: FormData,
): Promise<{ status: "idle" | "done" | "error"; message?: string }> {
  const parsed = changePasswordSchema.safeParse({
    password: String(formData.get("password") ?? ""),
    confirm: String(formData.get("confirm") ?? ""),
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };
  if (!isSupabaseAuthConfigured()) return { status: "error", message: "Sign-in isn't set up." };
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { status: "error", message: "Sign in again, then change your password." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    console.warn("[auth] password change failed", { status: error.status, code: error.code });
    return {
      status: "error",
      message: error.code === "same_password" ? "That's your current password. Pick a new one." : error.message,
    };
  }
  return { status: "done", message: "Password changed." };
}

export async function signOut(): Promise<void> {
  if (isSupabaseAuthConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect("/login?signed_out=1");
}
