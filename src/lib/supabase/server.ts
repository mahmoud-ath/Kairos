import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { shouldUseSecureCookies } from "@/lib/auth-rules";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 *
 * Kairos keeps the session in cookies. A Server Component cannot write cookies,
 * so the write below is allowed to fail silently — `src/middleware.ts` is what
 * actually refreshes the session, exactly as `@supabase/ssr` recommends.
 */

/**
 * Session cookie hardening.
 *
 * No browser code reads or writes the session (every auth call is a Server
 * Action), so the cookies can be `httpOnly` — invisible to any injected script —
 * and `Secure` on an HTTPS deployment. `SameSite=Lax` still lets the OAuth and
 * email-confirmation redirects come back to `/auth/callback` while blocking a
 * cross-site POST from riding an existing session.
 */
const SESSION_COOKIE_OPTIONS = {
  path: "/",
  sameSite: "lax",
  httpOnly: true,
  secure: shouldUseSecureCookies(),
} as const;

/** True when the Supabase project is configured for this deployment. */
export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

export async function createSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Authentication is enabled but Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see docs/auth-setup.md), or set KAIROS_AUTH_DISABLED=true for local development.",
    );
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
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
          // Called from a Server Component: middleware owns the refresh.
        }
      },
    },
  });
}
