import { NextResponse, type NextRequest } from "next/server";

import { forwardedClientIp, isEmailAllowed, safeNextPath } from "@/lib/auth-rules";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { consumeRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Where Supabase sends the browser back to.
 *
 * Google sign-in and email confirmation both return here with a one-time
 * `code`, which is exchanged for a session. Because this is a Route Handler it
 * is allowed to write the session cookies — a Server Component is not, which is
 * why the exchange cannot happen on the page itself.
 */

/** A redirect that carries or clears a session cookie must never be cached. */
function redirectTo(request: NextRequest, path: string): NextResponse {
  const response = NextResponse.redirect(new URL(path, request.nextUrl.origin));
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");

  // The same hardened open-redirect guard the pages use — backslashes and
  // control characters are refused, not just `//host`.
  const next = safeNextPath(searchParams.get("next"));

  // The provider can send an error back (for example the user cancelled).
  if (searchParams.get("error")) {
    return redirectTo(request, "/login?error=oauth");
  }

  if (!code) {
    return redirectTo(request, "/login?error=missing_code");
  }

  // A code is single-use, but this endpoint is anonymous and cheap to hit.
  const ip =
    forwardedClientIp(request.headers.get("x-forwarded-for")) ??
    forwardedClientIp(request.headers.get("x-real-ip")) ??
    "unknown";
  const limit = await consumeRateLimit(`ip:${ip}`, "auth");
  if (!limit.allowed) {
    return redirectTo(request, "/login?error=rate_limited");
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return redirectTo(request, "/login?error=oauth");
  }

  // Enforce the allow-list before the visitor ever holds a usable session.
  if (!isEmailAllowed(data.user?.email)) {
    await supabase.auth.signOut();
    return redirectTo(request, "/login?error=not_allowed");
  }

  return redirectTo(request, next);
}