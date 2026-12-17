/**
 * User-facing copy for Supabase Auth failures.
 *
 * Raw provider messages are deliberately never shown: they leak implementation
 * details, and some of them ("User already registered") are an account
 * enumeration oracle. Each function maps the provider's error *code* to a short
 * sentence that tells the person what to do without confirming whether an
 * account exists.
 *
 * Pure and dependency-free, so the mapping is unit-tested.
 */

const RATE_LIMITED_CODES = new Set([
  "over_request_rate_limit",
  "over_email_send_rate_limit",
  "over_sms_send_rate_limit",
]);

const RATE_LIMITED_MESSAGE =
  "Too many attempts. Please wait a few minutes and try again.";

export function signInErrorMessage(code?: string | null): string {
  switch (code) {
    case "invalid_credentials":
    // Same wording for a missing user and a wrong password: never confirm which
    // half failed.
    case "user_not_found":
      return "Incorrect email or password.";
    case "email_not_confirmed":
      return "Confirm your email address first — check your inbox for the link.";
    case "user_banned":
      return "This account has been disabled.";
    case "invalid_email":
    case "validation_failed":
      return "Enter a valid email address and password.";
    case "signup_disabled":
      return "Sign-in is not available right now.";
    default:
      if (code && RATE_LIMITED_CODES.has(code)) return RATE_LIMITED_MESSAGE;
      return "We could not complete that sign-in. Please try again.";
  }
}

export function signUpErrorMessage(code?: string | null): string {
  switch (code) {
    case "user_already_exists":
    case "email_exists":
      // Deliberately vague: confirming that an address is registered is an
      // enumeration oracle. Point at sign-in without saying the account exists.
      return "We could not create an account with that email. If you already have one, try signing in instead.";
    case "weak_password":
      return "That password is too weak. Choose a longer one with a mix of letters and numbers.";
    case "signup_disabled":
      return "New sign-ups are closed right now.";
    case "email_address_invalid":
    case "email_address_not_authorized":
    case "validation_failed":
      return "Enter a valid email address and a password of at least 8 characters.";
    default:
      if (code && RATE_LIMITED_CODES.has(code)) return RATE_LIMITED_MESSAGE;
      return "We could not complete that sign-up. Please try again.";
  }
}

export function passwordChangeErrorMessage(code?: string | null): string {
  switch (code) {
    case "same_password":
      return "Choose a password that is different from your current one.";
    case "weak_password":
      return "That password is too weak. Choose a longer one with a mix of letters and numbers.";
    case "reauth_needed":
    case "reauthentication_needed":
      return "For your security, sign in again before changing your password.";
    default:
      if (code && RATE_LIMITED_CODES.has(code)) return RATE_LIMITED_MESSAGE;
      return "We could not update your password. Please try again.";
  }
}
