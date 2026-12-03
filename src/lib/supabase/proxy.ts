import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { PARTNER_INVITE_COOKIE } from "@/lib/partner-invite";
import { getPublicEnv } from "@/lib/env";

const PUBLIC_PATHS = ["/join", "/login", "/signup", "/forgot-password", "/privacy", "/auth/callback", "/api/cron", "/api/push/hook", "/api/version", "/api/webhooks"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Refreshes the Supabase session cookie on every request and redirects
 * signed-out visitors to /login. This is a convenience layer only — real
 * authorization happens in the database (RLS + RPC checks) and in server
 * layouts (src/lib/access.ts).
 */
export async function updateSession(request: NextRequest) {
  const env = getPublicEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // getClaims() validates the JWT (signature + expiry) and refreshes if needed.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const { pathname } = request.nextUrl;

  // Bind local snapshots to this verified login. This marker grants no API access.
  const claims = data?.claims;
  const offlineSession = signedIn && claims?.session_id ? claims.sub + "." + claims.session_id : "";
  if (request.cookies.get("offline_session")?.value !== offlineSession) {
    response.cookies.set("offline_session", offlineSession, { path: "/", sameSite: "lax",
      secure: request.nextUrl.protocol === "https:", maxAge: offlineSession ? 7 * 86400 : 0 });
  }

  if (!signedIn && !isPublic(pathname) && pathname !== "/") {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ ok: false, error: { message: "Not signed in", code: "unauthenticated" } }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  if (signedIn && pathname === "/chat" && request.cookies.has(PARTNER_INVITE_COOKIE)) {
    const url = request.nextUrl.clone();
    url.pathname = "/join/accept";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  if (signedIn && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/chat";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  return response;
}
