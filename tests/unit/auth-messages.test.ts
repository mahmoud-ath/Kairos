import { describe, expect, it } from "vitest";

import {
  passwordChangeErrorMessage,
  signInErrorMessage,
  signUpErrorMessage,
} from "@/lib/auth-messages";

describe("sign-in error messages", () => {
  it("does not reveal whether the email or the password was wrong", () => {
    expect(signInErrorMessage("invalid_credentials")).toBe("Incorrect email or password.");
    expect(signInErrorMessage("user_not_found")).toBe("Incorrect email or password.");
  });

  it("explains an unconfirmed address and a banned account", () => {
    expect(signInErrorMessage("email_not_confirmed")).toMatch(/Confirm your email/);
    expect(signInErrorMessage("user_banned")).toMatch(/disabled/);
  });

  it("maps provider rate limits to a wait message", () => {
    expect(signInErrorMessage("over_request_rate_limit")).toMatch(/Too many attempts/);
    expect(signInErrorMessage("over_email_send_rate_limit")).toMatch(/Too many attempts/);
  });

  it("falls back to neutral copy for unknown or missing codes", () => {
    expect(signInErrorMessage(undefined)).toBe(
      "We could not complete that sign-in. Please try again.",
    );
    expect(signInErrorMessage("something_new")).not.toMatch(/supabase|SQL|token/i);
  });
});

describe("sign-up error messages", () => {
  it("does not confirm that an email address is already registered", () => {
    const message = signUpErrorMessage("user_already_exists");
    expect(message).not.toMatch(/already registered/i);
    expect(message).toMatch(/try signing in instead/);
    expect(signUpErrorMessage("email_exists")).toBe(message);
  });

  it("explains a weak password and closed sign-ups", () => {
    expect(signUpErrorMessage("weak_password")).toMatch(/too weak/);
    expect(signUpErrorMessage("signup_disabled")).toMatch(/closed/);
  });

  it("keeps the fallback neutral", () => {
    expect(signUpErrorMessage("unknown")).toBe(
      "We could not complete that sign-up. Please try again.",
    );
  });
});

describe("password-change error messages", () => {
  it("explains reused and weak passwords", () => {
    expect(passwordChangeErrorMessage("same_password")).toMatch(/different/);
    expect(passwordChangeErrorMessage("weak_password")).toMatch(/too weak/);
  });

  it("asks for re-authentication when the provider requires it", () => {
    expect(passwordChangeErrorMessage("reauthentication_needed")).toMatch(/sign in again/);
  });

  it("keeps the fallback neutral", () => {
    expect(passwordChangeErrorMessage("unknown")).toBe(
      "We could not update your password. Please try again.",
    );
  });
});
