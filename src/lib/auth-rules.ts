/**
 * Email allowlist rules.
 *
 * Pure and dependency-free on purpose: the middleware runs in the edge runtime
 * and cannot import `next/headers`, but it must apply exactly the same rule as
 * the server-side guard in `src/server/auth.ts`.
 *
 * `KAIROS_ALLOWED_EMAILS` is a comma-separated list. Leaving it empty means
 * "any user that exists in the Supabase project" — see DEPLOYMENT.md §10.9.
 */
export function allowedEmails(): string[] {
  return (process.env.KAIROS_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isEmailAllowed(email: string | null | undefined): boolean {
  const allowed = allowedEmails();
  if (allowed.length === 0) return true;
  if (!email) return false;
  return allowed.includes(email.toLowerCase());
}

/**
 * Is this a hosted deployment rather than somebody's machine?
 *
 * Vercel sets `VERCEL=1` and `VERCEL_ENV` to `production`, `preview` or
 * `development`. **Preview counts as hosted**: preview URLs are reachable from the
 * internet and inherit the project's environment variables.
 *
 * `next dev` and `next start` on a laptop set neither, which is what keeps local
 * development and the Playwright suite working.
 */
export function isHostedDeployment(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env.VERCEL === "1") return true;
  return env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview";
}

/**
 * Is the sign-in gate switched off?
 *
 * `KAIROS_AUTH_DISABLED=true` exists for local development and the Playwright
 * suite. It is **never honoured on a hosted deployment**: one stray variable would
 * turn every account's workspace into one shared workspace, visible to anybody who
 * loaded the site, and nothing else in the app could tell the difference.
 *
 * Pure and shared, because the middleware (edge runtime) and `server/auth.ts` (node)
 * must apply exactly the same rule.
 */
export function isUnauthenticatedModeEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (isHostedDeployment(env)) return false;
  return env.KAIROS_AUTH_DISABLED === "true";
}

/**
 * The longest `?next=` value accepted. Anything longer is a mistake or an
 * attempt to stuff data into the Location header.
 */
export const NEXT_PATH_MAX_LENGTH = 2048;

/**
 * Where to send somebody after signing in.
 *
 * Only a path on this app is ever accepted — never an absolute URL, and never a
 * protocol-relative `//host` — so a crafted `?next=` cannot turn the sign-in page
 * into an open redirect.
 *
 * Browsers normalise a backslash to a forward slash in a URL path, so `\` is
 * refused *anywhere* (not just after the leading `/`): `/\\host` and
 * `/anything\\..\\//host` both reach another origin. Control characters are
 * refused too — a CR/LF in a Location header is header injection, and a NUL can
 * truncate what a parser sees.
 */
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/")) return "/today";
  if (value.length > NEXT_PATH_MAX_LENGTH) return "/today";
  if (value.startsWith("//") || value.includes("\\")) return "/today";
  if (/[\u0000-\u001f\u007f]/.test(value)) return "/today";
  return value;
}

/** The longest password bcrypt will actually read (Supabase hashes with it). */
export const PASSWORD_MAX_LENGTH = 72;
export const PASSWORD_MIN_LENGTH = 8;

/** The longest email address RFC 5321 allows. */
export const EMAIL_MAX_LENGTH = 254;

/** Normalise an email address before it reaches the auth service. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * What is wrong with a password the user is *choosing*, or `null` when it is
 * acceptable.
 *
 * Applied to sign-up and password changes only — sign-in must accept whatever
 * the account already has. `PASSWORD_MAX_LENGTH` matters: bcrypt ignores
 * everything past 72 bytes, so accepting a longer password would silently drop
 * its tail and let two different inputs open the same account.
 */
export function passwordProblem(password: string): string | null {
  if (password.trim().length === 0) {
    return "A password cannot be only spaces.";
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Choose a password with at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Passwords can be at most ${PASSWORD_MAX_LENGTH} characters.`;
  }
  return null;
}

/**
 * The client address from an `x-forwarded-for` header.
 *
 * Vercel (and most proxies) append the real client to the left of the list.
 * Only a plausible IPv4/IPv6 token is accepted, so a garbage header cannot
 * become an arbitrarily long rate-limit key. **Never used for authorisation** —
 * only to throttle anonymous auth attempts.
 */
export function forwardedClientIp(header: string | null | undefined): string | null {
  if (!header) return null;
  const first = header.split(",")[0]?.trim();
  if (!first || first.length > 64) return null;
  if (!/^[0-9a-fA-F:.]+$/.test(first)) return null;
  return first;
}

/**
 * Should session cookies carry the `Secure` attribute?
 *
 * True on a hosted deployment and whenever the canonical URL is HTTPS. A local
 * `http://localhost` run keeps working (browsers treat localhost as a secure
 * context anyway), while a plain-HTTP deployment is not handed a cookie it
 * cannot send back.
 */
export function shouldUseSecureCookies(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (isHostedDeployment(env)) return true;
  return (env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://");
}

/**
 * Route classification, shared by the middleware and its tests.
 *
 * Pure and dependency-free for the same reason as the rules above, and so the
 * access matrix can be tested without standing up Supabase.
 *
 * Every entry is matched **exactly**. Prefix matching would be a security bug:
 * `/api/healthy-thing` must not inherit `/api/health`'s exemption, and an
 * unknown path like `/admin` must stay protected rather than fall through.
 */

/** The public landing page. No session, and no Supabase project required. */
export const LANDING_PATH = "/";

/**
 * Static marketing pages, served exactly like the landing page: no session
 * refresh, no Supabase project, and no redirect for a signed-in visitor.
 *
 * Keep this list in step with `src/app/(marketing)` — a page added there without
 * an entry here is protected by the gate, which would make it answer 307 to
 * `/login` for everyone who is signed out.
 */
export const MARKETING_PATHS = [LANDING_PATH, "/self-host"] as const;

/** Pages that only make sense while signed out. */
export const AUTH_PATHS = ["/login", "/register"] as const;

/**
 * Reachable without a session.
 *
 * The sign-in pages are included: they are where a signed-out visitor is *sent*,
 * so they must never redirect to themselves.
 */
export const PUBLIC_PATHS = [
  // The landing page and the self-hosting guide.
  ...MARKETING_PATHS,
  // Uptime checks run before a session exists.
  "/api/health",
  // Where Supabase returns the browser after Google sign-in or an email
  // confirmation — it must never be redirected away.
  "/auth/callback",
  // The daily reminder broadcast. A scheduler has no session, so the route
  // authenticates its caller with a shared secret of its own — and it must not
  // be redirected, because a scheduled request does not follow redirects.
  "/api/cron/daily-reminder",
  // The service worker. Static files are already excluded from middleware by the
  // matcher, so this is belt and braces: a browser cannot register a script it is
  // not allowed to fetch, and a worker that 307s to `/login` fails silently.
  "/sw.js",
  // The generated social card (`src/app/opengraph-image.tsx`). Unlike the other
  // assets it is a route with no file extension, so the matcher does not skip it:
  // without this entry `og:image` answers 307 to `/login` and every link preview —
  // Google's included — shows an empty frame. It contains no account data.
  "/opengraph-image",
  ...AUTH_PATHS,
] as const;

/**
 * `/today/` and `/today` are the same route — Next redirects the former — but
 * middleware sees the raw pathname first, so collapse it here.
 */
function normalizePath(pathname: string): string {
  if (pathname.length <= 1) return pathname;
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export function isPublicPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return PUBLIC_PATHS.some((candidate) => candidate === path);
}

/** True for the statically rendered marketing pages (`MARKETING_PATHS`). */
export function isMarketingPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return (MARKETING_PATHS as readonly string[]).includes(path);
}

export function isAuthPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return AUTH_PATHS.some((candidate) => candidate === path);
}
