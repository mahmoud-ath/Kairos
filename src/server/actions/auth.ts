"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { forwardedClientIp, isEmailAllowed, safeNextPath } from "@/lib/auth-rules";
import {
  passwordChangeErrorMessage,
  signInErrorMessage,
  signUpErrorMessage,
} from "@/lib/auth-messages";
import { rateLimitMessage } from "@/lib/rate-limit";
import {
  changePasswordInputSchema,
  firstErrorMessage,
  oauthInputSchema,
  signInInputSchema,
  signUpInputSchema,
} from "@/lib/validation";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { consumeRateLimit } from "@/server/rate-limit";
import type { ActionResult } from "@/types/kairos";

/**
 * Authentication actions.
 *
 * Every credential is handled on the server rather than the browser, which buys
 * three things the browser-only flow could not have:
 *
 * 1. **Rate limiting.** Anonymous auth attempts are throttled before they reach
 *    Supabase, keyed on the client address (see docs/rate-limiting.md).
 * 2. **Validation.** The same Zod boundary as every other Server Action.
 * 3. **Opaque errors.** Raw provider messages (which include an account
 *    enumeration oracle) are mapped to neutral copy in `lib/auth-messages.ts`.
 *
 * The session itself lives in an httpOnly cookie written by the server client
 * (`lib/supabase/server.ts`), so no token is ever exposed to page JavaScript.
 */

const AUTH_UNAVAILABLE = "Sign-in is not configured on this deployment.";
const SESSION_EXPIRED = "Your session has expired. Sign in again and try once more.";

function failure(error: string, retryAfterSeconds?: number): ActionResult<never> {
  return retryAfterSeconds === undefined
    ? { ok: false, error }
    : { ok: false, error, retryAfterSeconds };
}

/**
 * The caller's address, for throttling anonymous auth attempts. Never used to
 * authorise anything — only to pick a rate-limit bucket.
 */
async function authClientIdentifier(): Promise<string> {
  const requestHeaders = await headers();
  const ip =
    forwardedClientIp(requestHeaders.get("x-forwarded-for")) ??
    forwardedClientIp(requestHeaders.get("x-real-ip")) ??
    "unknown";
  return `ip:${ip}`;
}

async function authRateLimitFailure(
  identifier: string,
): Promise<ActionResult<never> | null> {
  const outcome = await consumeRateLimit(identifier, "auth");
  if (outcome.allowed) return null;
  return failure(rateLimitMessage(outcome), outcome.retryAfterSeconds);
}

/**
 * The origin the browser is on, used when telling Supabase where to send the
 * visitor back. Prefers the configured canonical URL; falls back to the request
 * headers for a self-hosted deployment that did not set `NEXT_PUBLIC_APP_URL`.
 * Supabase also validates the redirect URL against its own allow-list.
 */
async function siteOrigin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
  if (configured) return configured;

  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const proto = requestHeaders.get("x-forwarded-proto") ?? "http";
  return host ? `${proto}://${host}` : "http://localhost:3000";
}

function callbackUrl(origin: string, next: string): string {
  return `${origin}/auth/callback?next=${encodeURIComponent(safeNextPath(next))}`;
}

/** Sign in with email and password. */
export async function signInAction(input: {
  email: string;
  password: string;
  next?: string;
}): Promise<ActionResult<{ next: string }>> {
  const parsed = signInInputSchema.safeParse(input);
  if (!parsed.success) return failure(firstErrorMessage(parsed.error));

  const limited = await authRateLimitFailure(await authClientIdentifier());
  if (limited) return limited;

  if (!isSupabaseConfigured()) return failure(AUTH_UNAVAILABLE);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) return failure(signInErrorMessage(error?.code));

  // Same allow-list rule as the middleware: an account outside the list never
  // keeps a session, not even for the request that created it.
  if (!isEmailAllowed(data.user.email)) {
    await supabase.auth.signOut();
    return failure("That account is not allowed to use this workspace.");
  }

  return { ok: true, data: { next: safeNextPath(parsed.data.next) } };
}

/** Create an account. `needsConfirmation` is true when an email link is required. */
export async function signUpAction(input: {
  email: string;
  password: string;
  next?: string;
}): Promise<ActionResult<{ needsConfirmation: boolean; next: string }>> {
  const parsed = signUpInputSchema.safeParse(input);
  if (!parsed.success) return failure(firstErrorMessage(parsed.error));

  const limited = await authRateLimitFailure(await authClientIdentifier());
  if (limited) return limited;

  if (!isSupabaseConfigured()) return failure(AUTH_UNAVAILABLE);

  const next = safeNextPath(parsed.data.next);
  const origin = await siteOrigin();
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { emailRedirectTo: callbackUrl(origin, next) },
  });

  if (error) return failure(signUpErrorMessage(error.code));

  return { ok: true, data: { needsConfirmation: !data.session, next } };
}

/** Start Google sign-in. Returns the provider URL for the browser to visit. */
export async function startGoogleOAuthAction(input: {
  next?: string;
}): Promise<ActionResult<{ url: string }>> {
  const parsed = oauthInputSchema.safeParse(input ?? {});
  if (!parsed.success) return failure(firstErrorMessage(parsed.error));

  const limited = await authRateLimitFailure(await authClientIdentifier());
  if (limited) return limited;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl || !isSupabaseConfigured()) return failure(AUTH_UNAVAILABLE);

  const next = safeNextPath(parsed.data.next);
  const origin = await siteOrigin();
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl(origin, next) },
  });

  if (error || !data.url) {
    return failure("We could not reach Google. Please try again.");
  }

  // Only ever send the browser to the configured Supabase project.
  try {
    const target = new URL(data.url);
    const expected = new URL(supabaseUrl);
    if (target.origin !== expected.origin) {
      return failure("We could not reach Google. Please try again.");
    }
  } catch {
    return failure("We could not reach Google. Please try again.");
  }

  return { ok: true, data: { url: data.url } };
}

/** Change the signed-in account's password. */
export async function changePasswordAction(input: {
  password: string;
}): Promise<ActionResult<{ updated: true }>> {
  const parsed = changePasswordInputSchema.safeParse(input);
  if (!parsed.success) return failure(firstErrorMessage(parsed.error));

  if (!isSupabaseConfigured()) return failure(AUTH_UNAVAILABLE);

  const supabase = await createSupabaseServerClient();
  // The session lives in an httpOnly cookie the server can read; the browser
  // never holds a token it could hand to this action.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return failure(SESSION_EXPIRED);
  if (!isEmailAllowed(user.email)) {
    await supabase.auth.signOut();
    return failure("That account is not allowed to use this workspace.");
  }

  const limit = await consumeRateLimit(`user:${user.id}`, "auth");
  if (!limit.allowed) {
    return failure(rateLimitMessage(limit), limit.retryAfterSeconds);
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) return failure(passwordChangeErrorMessage(error.code));

  return { ok: true, data: { updated: true } };
}

/**
 * Sign out and return to the sign-in page.
 *
 * Not wrapped in `runAction`: `redirect()` signals by throwing, and the shared
 * helper would swallow that into an error result.
 */
export async function signOutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }

  revalidatePath("/", "layout");
  redirect("/login");
}
