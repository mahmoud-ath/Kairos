import { afterEach, describe, expect, it, vi } from "vitest";

import {
  allowedEmails,
  AUTH_PATHS,
  forwardedClientIp,
  isAuthPath,
  isEmailAllowed,
  isHostedDeployment,
  isMarketingPath,
  isPublicPath,
  isUnauthenticatedModeEnabled,
  LANDING_PATH,
  MARKETING_PATHS,
  NEXT_PATH_MAX_LENGTH,
  normalizeEmail,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordProblem,
  PUBLIC_PATHS,
  safeNextPath,
  shouldUseSecureCookies,
} from "@/lib/auth-rules";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("allowedEmails", () => {
  it("is empty when nothing is configured", () => {
    vi.stubEnv("KAIROS_ALLOWED_EMAILS", "");
    expect(allowedEmails()).toEqual([]);
  });

  it("splits, trims and lowercases the list", () => {
    vi.stubEnv("KAIROS_ALLOWED_EMAILS", " Me@Example.com , other@example.com ");
    expect(allowedEmails()).toEqual(["me@example.com", "other@example.com"]);
  });
});

describe("isEmailAllowed", () => {
  it("allows anyone when no allowlist is configured", () => {
    vi.stubEnv("KAIROS_ALLOWED_EMAILS", "");
    expect(isEmailAllowed("anyone@example.com")).toBe(true);
  });

  it("matches an allowlisted email case-insensitively", () => {
    vi.stubEnv("KAIROS_ALLOWED_EMAILS", "me@example.com,second@example.com");
    expect(isEmailAllowed("ME@EXAMPLE.COM")).toBe(true);
    expect(isEmailAllowed("second@example.com")).toBe(true);
  });

  it("rejects unknown and missing emails once an allowlist is set", () => {
    vi.stubEnv("KAIROS_ALLOWED_EMAILS", "me@example.com");
    expect(isEmailAllowed("intruder@example.com")).toBe(false);
    expect(isEmailAllowed(null)).toBe(false);
    expect(isEmailAllowed(undefined)).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps a path on this app", () => {
    expect(safeNextPath("/today")).toBe("/today");
    expect(safeNextPath("/categories/abc?x=1")).toBe("/categories/abc?x=1");
  });

  it("falls back to /today when nothing was asked for", () => {
    expect(safeNextPath(undefined)).toBe("/today");
    expect(safeNextPath(null)).toBe("/today");
    expect(safeNextPath("")).toBe("/today");
  });

  it("refuses to become an open redirect", () => {
    expect(safeNextPath("https://evil.example.com")).toBe("/today");
    expect(safeNextPath("//evil.example.com")).toBe("/today");
    expect(safeNextPath("javascript:alert(1)")).toBe("/today");
  });

  it("refuses the backslash form, which browsers normalise to //host", () => {
    expect(safeNextPath("/\\evil.example.com")).toBe("/today");
  });

  it("keeps a nested path on this app", () => {
    expect(safeNextPath("/categories/abc")).toBe("/categories/abc");
    expect(safeNextPath("/settings")).toBe("/settings");
  });

  it("refuses a backslash anywhere in the path", () => {
    expect(safeNextPath("/today\\..\\//evil.example.com")).toBe("/today");
  });

  it("refuses control characters that could split the Location header", () => {
    expect(safeNextPath("/today\r\nSet-Cookie: x=1")).toBe("/today");
    expect(safeNextPath("/today\u0000")).toBe("/today");
  });

  it("refuses an absurdly long next path", () => {
    expect(safeNextPath("/" + "a".repeat(NEXT_PATH_MAX_LENGTH))).toBe("/today");
  });
});

describe("password rules", () => {
  it("accepts a password at the boundaries", () => {
    expect(passwordProblem("a".repeat(PASSWORD_MIN_LENGTH))).toBeNull();
    expect(passwordProblem("a".repeat(PASSWORD_MAX_LENGTH))).toBeNull();
  });

  it("rejects too short, too long and all-whitespace passwords", () => {
    expect(passwordProblem("a".repeat(PASSWORD_MIN_LENGTH - 1))).toMatch(/at least/);
    expect(passwordProblem("a".repeat(PASSWORD_MAX_LENGTH + 1))).toMatch(/at most/);
    expect(passwordProblem("         ")).toMatch(/only spaces/);
  });
});

describe("email normalisation", () => {
  it("trims and lowercases before it reaches the auth service", () => {
    expect(normalizeEmail("  Me@Example.COM  ")).toBe("me@example.com");
  });
});

describe("session cookie flags", () => {
  it("marks cookies Secure on a hosted deployment or an https canonical URL", () => {
    expect(shouldUseSecureCookies({ VERCEL: "1" })).toBe(true);
    expect(shouldUseSecureCookies({ VERCEL_ENV: "production" })).toBe(true);
    expect(shouldUseSecureCookies({ NEXT_PUBLIC_APP_URL: "https://kairos.example.com" })).toBe(true);
  });

  it("keeps local http development working", () => {
    expect(shouldUseSecureCookies({})).toBe(false);
    expect(shouldUseSecureCookies({ NEXT_PUBLIC_APP_URL: "http://localhost:3000" })).toBe(false);
  });
});

describe("client IP from a proxy header", () => {
  it("takes the left-most address, trimming whitespace", () => {
    expect(forwardedClientIp(" 203.0.113.7 , 10.0.0.1 ")).toBe("203.0.113.7");
    expect(forwardedClientIp("2001:db8::1")).toBe("2001:db8::1");
  });

  it("rejects missing or implausible values", () => {
    expect(forwardedClientIp(null)).toBeNull();
    expect(forwardedClientIp("")).toBeNull();
    expect(forwardedClientIp("not-an-ip")).toBeNull();
    expect(forwardedClientIp("1.2.3.4" + "x".repeat(80))).toBeNull();
  });
});

/**
 * The access matrix the middleware applies — whether a request is served,
 * bounced to sign-in, or sent on to the workspace. Pure, so it is testable
 * without standing up Supabase.
 */
describe("isPublicPath", () => {
  it("serves the landing page to anyone, signed in or out", () => {
    expect(LANDING_PATH).toBe("/");
    expect(isPublicPath(LANDING_PATH)).toBe(true);
  });

  it("serves the marketing pages without a session", () => {
    // The Docker guide is static content, like the landing page: a signed-out
    // visitor must never be bounced to `/login` for reading it.
    for (const path of MARKETING_PATHS) {
      expect(isMarketingPath(path)).toBe(true);
      expect(isPublicPath(path)).toBe(true);
    }
    expect(isMarketingPath("/self-host/")).toBe(true);
    expect(isMarketingPath("/today")).toBe(false);
  });

  it("serves the routes that exist before a session does", () => {
    expect(isPublicPath("/api/health")).toBe(true);
    expect(isPublicPath("/auth/callback")).toBe(true);
  });

  it("serves the sign-in pages, so they cannot redirect to themselves", () => {
    for (const path of AUTH_PATHS) {
      expect(isPublicPath(path)).toBe(true);
    }
  });

  it("recognises every path it declares public", () => {
    for (const path of PUBLIC_PATHS) {
      expect(isPublicPath(path)).toBe(true);
    }
  });

  it("does not serve the workspace", () => {
    for (const path of [
      "/today",
      "/tasks",
      "/completed",
      "/categories/abc",
      "/statistics",
      "/settings",
      "/api/backup",
    ]) {
      expect(isPublicPath(path)).toBe(false);
    }
  });

  it("fails closed for a path that does not exist", () => {
    expect(isPublicPath("/admin")).toBe(false);
    expect(isPublicPath("/whatever")).toBe(false);
  });

  it("matches exactly, so a lookalike does not inherit the exemption", () => {
    expect(isPublicPath("/api/healthy-looking")).toBe(false);
    expect(isPublicPath("/auth/callback-extra")).toBe(false);
    expect(isPublicPath("/login-help")).toBe(false);
  });

  it("ignores a trailing slash, which Next redirects anyway", () => {
    expect(isPublicPath("/api/health/")).toBe(true);
    expect(isPublicPath("/login/")).toBe(true);
    expect(isPublicPath("/today/")).toBe(false);
  });
});

describe("isAuthPath", () => {
  it("recognises exactly the sign-in pages", () => {
    expect(AUTH_PATHS).toEqual(["/login", "/register"]);
    expect(isAuthPath("/login")).toBe(true);
    expect(isAuthPath("/register")).toBe(true);
  });

  it("does not treat lookalikes as sign-in pages", () => {
    expect(isAuthPath("/registering")).toBe(false);
    expect(isAuthPath("/login-help")).toBe(false);
    expect(isAuthPath("/")).toBe(false);
  });

  it("ignores a trailing slash", () => {
    expect(isAuthPath("/login/")).toBe(true);
    expect(isAuthPath("/register/")).toBe(true);
  });
});

describe("where the sign-in gate can be switched off", () => {
  const local = {};
  const disabled = { KAIROS_AUTH_DISABLED: "true" };

  it("is a local-only switch", () => {
    expect(isUnauthenticatedModeEnabled(local)).toBe(false);
    expect(isUnauthenticatedModeEnabled(disabled)).toBe(true);
    expect(isUnauthenticatedModeEnabled({ KAIROS_AUTH_DISABLED: "TRUE" })).toBe(false);
  });

  it("is never honoured on a hosted deployment", () => {
    // The whole point: one stray variable must not turn a public app into a
    // shared workspace.
    expect(isUnauthenticatedModeEnabled({ ...disabled, VERCEL: "1" })).toBe(false);
    expect(
      isUnauthenticatedModeEnabled({ ...disabled, VERCEL_ENV: "production" }),
    ).toBe(false);
    // Previews are publicly reachable too, and inherit the same variables.
    expect(isUnauthenticatedModeEnabled({ ...disabled, VERCEL_ENV: "preview" })).toBe(false);
  });

  it("recognises what counts as hosted", () => {
    expect(isHostedDeployment(local)).toBe(false);
    expect(isHostedDeployment({ VERCEL_ENV: "development" })).toBe(false);
    expect(isHostedDeployment({ VERCEL: "1" })).toBe(true);
    expect(isHostedDeployment({ VERCEL_ENV: "production" })).toBe(true);
    expect(isHostedDeployment({ VERCEL_ENV: "preview" })).toBe(true);
  });
});
