import { describe, expect, it } from "vitest";

import { NICKNAME_MAX_LENGTH } from "@/lib/constants";
import {
  fontScaleSchema,
  navModeSchema,
  reminderHourSchema,
  themeSchema,
  updateProfileSchema,
  updateSettingsSchema,
} from "@/lib/validation";

/**
 * Every setting a person can change crosses the Server Action boundary, so the
 * Zod schemas are the trust boundary: anything the UI can send must pass, and
 * anything a tampered request could add must fail.
 */

const accepts = (input: unknown) => updateSettingsSchema.safeParse(input).success;
const rejects = (input: unknown) => !updateSettingsSchema.safeParse(input).success;

describe("setting value schemas", () => {
  it("accepts the three themes and nothing else", () => {
    for (const theme of ["light", "dark", "system"]) {
      expect(themeSchema.safeParse(theme).success).toBe(true);
    }
    expect(themeSchema.safeParse("auto").success).toBe(false);
    expect(themeSchema.safeParse("DARK").success).toBe(false);
  });

  it("accepts the four text sizes and nothing else", () => {
    for (const scale of ["compact", "default", "large", "larger"]) {
      expect(fontScaleSchema.safeParse(scale).success).toBe(true);
    }
    expect(fontScaleSchema.safeParse("huge").success).toBe(false);
  });

  it("accepts the two sidebar layouts and nothing else", () => {
    expect(navModeSchema.safeParse("expanded").success).toBe(true);
    expect(navModeSchema.safeParse("rail").success).toBe(true);
    expect(navModeSchema.safeParse("compact").success).toBe(false);
    expect(navModeSchema.safeParse("").success).toBe(false);
  });

  it("keeps the reminder hour between 0 and 23, whole", () => {
    expect(reminderHourSchema.safeParse(0).success).toBe(true);
    expect(reminderHourSchema.safeParse(23).success).toBe(true);
    expect(reminderHourSchema.safeParse(24).success).toBe(false);
    expect(reminderHourSchema.safeParse(-1).success).toBe(false);
    expect(reminderHourSchema.safeParse(7.5).success).toBe(false);
    expect(reminderHourSchema.safeParse("7").success).toBe(false);
  });
});

describe("updateSettingsSchema", () => {
  it("accepts a complete set of preferences", () => {
    expect(
      accepts({
        theme: "dark",
        timezone: "Europe/Berlin",
        weekStartsOn: 1,
        fontScale: "large",
        navMode: "rail",
        reminderHour: 21,
        dataToolsEnabled: true,
      }),
    ).toBe(true);
  });

  it("accepts any subset of fields", () => {
    expect(accepts({})).toBe(true);
    expect(accepts({ theme: "light" })).toBe(true);
    expect(accepts({ navMode: "rail" })).toBe(true);
    expect(accepts({ dataToolsEnabled: false })).toBe(true);
  });

  it("keeps the week start within 0–6, whole", () => {
    expect(accepts({ weekStartsOn: 0 })).toBe(true);
    expect(accepts({ weekStartsOn: 6 })).toBe(true);
    expect(rejects({ weekStartsOn: 7 })).toBe(true);
    expect(rejects({ weekStartsOn: -1 })).toBe(true);
    expect(rejects({ weekStartsOn: 1.5 })).toBe(true);
  });

  it("accepts real IANA time zones and refuses made-up ones", () => {
    expect(accepts({ timezone: "Africa/Casablanca" })).toBe(true);
    expect(accepts({ timezone: "UTC" })).toBe(true);
    expect(rejects({ timezone: "Mars/Olympus" })).toBe(true);
    expect(rejects({ timezone: "" })).toBe(true);
  });

  it("refuses unknown enum values for the layout and theme", () => {
    expect(rejects({ navMode: "sidebar" })).toBe(true);
    expect(rejects({ theme: "sepia" })).toBe(true);
    expect(rejects({ fontScale: "tiny" })).toBe(true);
  });

  it("refuses out-of-range reminder hours and non-boolean header tools", () => {
    expect(rejects({ reminderHour: 24 })).toBe(true);
    expect(rejects({ reminderHour: -3 })).toBe(true);
    expect(rejects({ dataToolsEnabled: "yes" })).toBe(true);
    expect(accepts({ reminderHour: 0, dataToolsEnabled: false })).toBe(true);
  });
});

describe("updateProfileSchema", () => {
  const acceptsProfile = (input: unknown) => updateProfileSchema.safeParse(input).success;
  const rejectsProfile = (input: unknown) => !updateProfileSchema.safeParse(input).success;

  it("trims a nickname", () => {
    const result = updateProfileSchema.safeParse({ nickname: "  Mahmoud  " });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.nickname).toBe("Mahmoud");
  });

  it("treats an empty nickname as 'no nickname' rather than an error", () => {
    const result = updateProfileSchema.safeParse({ nickname: "   " });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.nickname).toBeNull();
  });

  it("refuses a nickname longer than the limit", () => {
    expect(acceptsProfile({ nickname: "x".repeat(NICKNAME_MAX_LENGTH) })).toBe(true);
    expect(rejectsProfile({ nickname: "x".repeat(NICKNAME_MAX_LENGTH + 1) })).toBe(true);
  });

  it("accepts a catalogue avatar and refuses an unknown id", () => {
    expect(acceptsProfile({ avatarId: "leaf" })).toBe(true);
    expect(rejectsProfile({ avatarId: "not-an-avatar" })).toBe(true);
    expect(rejectsProfile({ avatarId: "" })).toBe(true);
  });

  it("refuses an empty change", () => {
    const result = updateProfileSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});
