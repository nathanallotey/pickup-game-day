import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { supabaseAuthEnv, supabaseEnv } from "@/lib/env";

/**
 * Per-request Supabase client bound to the visitor's auth cookies.
 * Use it to send magic links and read the signed-in admin/player session.
 * Create a new one per request (never share across requests).
 */
export async function createSupabaseServerClient() {
  const env = supabaseAuthEnv();
  const cookieStore = await cookies();

  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // src/proxy.ts refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

/**
 * Service-role client. Bypasses RLS. Server only.
 * Use for Auth admin tasks and Realtime broadcasts, not for game-state writes
 * (those go through Drizzle transactions in src/lib/services).
 */
export function createSupabaseAdminClient() {
  const env = supabaseEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
