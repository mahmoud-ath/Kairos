import { describe, expect, it } from "vitest";

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth-rules";
import {
  changePasswordInputSchema,
  signInInputSchema,
  signUpInputSchema,
} from "@/lib/validation";

describe("sign-in input", () => {
  it("trims and lowercases the email before it reaches Supabase", () => {
    const parsed = signInInputSchema.parse({
      email: "  Me@Example.COM ",
      password: "existing-password",
    });
    expect(parsed.email).toBe("me@example.com");
  });

  it("rejects an empty password and a malformed email", () => {
    expect(signInInputSchema.safeParse({ email: "a@b.com", password: "" }).success).toBe(false);
    expect(signInInputSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(
      false,
    );
  });

  it("does not impose the new-password policy on an existing password", () => {
    expect(
      signInInputSchema.safeParse({ email: "a@b.com", password: "short" }).success,
    ).toBe(true);
  });
});

describe("sign-up input", () => {
  it("accepts a password inside the bcrypt bounds", () => {
    const result = signUpInputSchema.safeParse({
      email: "a@b.com",
      password: "a".repeat(PASSWORD_MIN_LENGTH),
    });
    expect(result.success).toBe(true);
  });

  it("rejects passwords shorter than the floor or longer than bcrypt reads", () => {
    expect(
      signUpInputSchema.safeParse({ email: "a@b.com", password: "short" }).success,
    ).toBe(false);
    expect(
      signUpInputSchema.safeParse({
        email: "a@b.com",
        password: "a".repeat(PASSWORD_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
  });
});

describe("change-password input", () => {
  it("applies the same new-password rules", () => {
    expect(changePasswordInputSchema.safeParse({ password: "      " }).success).toBe(false);
    expect(
      changePasswordInputSchema.safeParse({ password: "a".repeat(PASSWORD_MIN_LENGTH) }).success,
    ).toBe(true);
  });
});
