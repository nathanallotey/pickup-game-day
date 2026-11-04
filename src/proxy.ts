import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authLandingRedirect } from "@/lib/auth-redirect";

/**
 * Keeps the Supabase sign-in session fresh (refreshes the auth cookies) on
 * the routes that use it, and sends signed-out visitors from /admin and /new
 * to /login. This is only an optimistic check: pages and Server Actions
 * verify admin access themselves via src/lib/auth.ts.
 *
 * It also catches magic-link landings on the home page (Supabase falls back to
 * the Site URL when a redirect URL isn't allowed) and forwards them to finish signing in.
 */
export async function proxy(request: NextRequest) {
  const landing = authLandingRedirect(request.nextUrl.pathname, request.nextUrl.searchParams);
  if (landing) {
    const target = request.nextUrl.clone();
    target.pathname = landing.pathname;
    target.search = landing.search;
    return NextResponse.redirect(target);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const devBypass = process.env.NODE_ENV === "development" && Boolean(process.env.DEV_ADMIN_EMAIL);
  if (!url || !key) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [header, value] of Object.entries(headers)) response.headers.set(header, value);
      },
    },
  });

  const { data } = await supabase.auth.getUser();
  const { pathname, search } = request.nextUrl;
  const protectedPath = pathname.startsWith("/admin") || pathname === "/new";
  if (protectedPath && !data.user && !devBypass) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = {
  matcher: ["/", "/admin/:path*", "/new", "/login", "/auth/:path*"],
};
