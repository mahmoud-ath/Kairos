import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { scopedPrisma } from "@/server/db";
import { getSettings, getSettingsRecord, updateSettings } from "@/server/services/settings";

/**
 * Every account preference, end to end through the settings service.
 *
 * Both tenants use random ids, so this can run against any database without
 * colliding with real data, and it cleans up after itself.
 */
const user = `test-settings-${randomUUID()}`;
const other = `test-settings-other-${randomUUID()}`;

async function wipe(userId: string) {
  await scopedPrisma(userId).settings.deleteMany();
}

beforeAll(async () => {
  await wipe(user);
  await wipe(other);
});

afterAll(async () => {
  await wipe(user);
  await wipe(other);
});

describe("account settings", () => {
  it("gives a first-time account the documented defaults", async () => {
    const record = await getSettingsRecord(user);
    expect(record).toMatchObject({
      theme: "system",
      weekStartsOn: 1,
      nickname: null,
      avatarId: "spark",
      fontScale: "default",
      navMode: "expanded",
      reminderHour: 1,
      dataToolsEnabled: false,
    });
    // A timezone is always resolved for a new account (guessed from the server
    // when the person has not chosen one yet).
    expect(record.timezone.length).toBeGreaterThan(0);
  });

  it("persists every preference through updateSettings", async () => {
    await updateSettings(user, {
      theme: "dark",
      timezone: "Europe/Berlin",
      weekStartsOn: 0,
      nickname: "Mahmoud",
      avatarId: "leaf",
      fontScale: "large",
      navMode: "rail",
      reminderHour: 21,
      dataToolsEnabled: true,
    });

    const row = await getSettings(user);
    expect(row).toMatchObject({
      theme: "dark",
      timezone: "Europe/Berlin",
      weekStartsOn: 0,
      nickname: "Mahmoud",
      avatarId: "leaf",
      fontScale: "large",
      navMode: "rail",
      reminderHour: 21,
      dataToolsEnabled: true,
    });

    // The serialized record the app reads mirrors the row.
    expect(await getSettingsRecord(user)).toMatchObject({
      theme: "dark",
      timezone: "Europe/Berlin",
      weekStartsOn: 0,
      nickname: "Mahmoud",
      avatarId: "leaf",
      fontScale: "large",
      navMode: "rail",
      reminderHour: 21,
      dataToolsEnabled: true,
    });
  });

  it("changes only the fields it is given", async () => {
    await updateSettings(user, { navMode: "expanded" });
    const record = await getSettingsRecord(user);
    expect(record.navMode).toBe("expanded");
    // Still the values written by the previous test.
    expect(record.theme).toBe("dark");
    expect(record.reminderHour).toBe(21);
    expect(record.fontScale).toBe("large");
  });

  it("handles each preference on its own", async () => {
    for (const patch of [
      { theme: "light" as const },
      { weekStartsOn: 6 },
      { fontScale: "compact" as const },
      { navMode: "rail" as const },
      { reminderHour: 8 },
      { dataToolsEnabled: false },
      { nickname: null },
      { avatarId: "spark" },
    ]) {
      await updateSettings(user, patch);
      const record = await getSettingsRecord(user);
      expect(record).toMatchObject(patch);
    }
  });

  it("maps an unrecognised stored layout back to the expanded sidebar", async () => {
    await scopedPrisma(user).settings.update({
      where: { userId: user },
      data: { navMode: "something-else" },
    });
    expect((await getSettingsRecord(user)).navMode).toBe("expanded");
    // Leave the row in a sane state for any later test.
    await updateSettings(user, { navMode: "rail" });
  });

  it("keeps one account's settings out of another's reach", async () => {
    await updateSettings(other, { theme: "light", navMode: "rail", reminderHour: 6 });
    await updateSettings(user, { theme: "dark", navMode: "expanded", reminderHour: 22 });

    const mine = await getSettingsRecord(user);
    const theirs = await getSettingsRecord(other);

    expect(mine).toMatchObject({ theme: "dark", navMode: "expanded", reminderHour: 22 });
    expect(theirs).toMatchObject({ theme: "light", navMode: "rail", reminderHour: 6 });
  });
});
