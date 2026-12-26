import "server-only";

import { cache } from "react";

import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { isValidTimeZone } from "@/lib/dates";
import type { FontScale, NavMode, SettingsRecord, ThemePreference } from "@/types/kairos";
import { prisma, type Prisma } from "@/server/db";

// Settings are keyed by their owner; there is no fixed singleton id any more.

/**
 * Re-exported so the many callers of `getSettingsRecord()` did not have to move;
 * the definition lives in `types/kairos.ts` because `lib/request-context.ts` needs
 * it and `lib/` may not import from `server/`.
 */
export type { SettingsRecord };

/** Best-effort guess of the server's timezone, used only for first-run setup. */
function detectTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && isValidTimeZone(zone) ? zone : DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/**
 * Read one owner's settings, creating the row on first use.
 * Every user has exactly one row, keyed by their id.
 */
export async function getSettings(
  userId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma,
) {
  const existing = await db.settings.findUnique({ where: { userId } });
  if (existing) return existing;

  return db.settings.upsert({
    where: { userId },
    update: {},
    create: { userId, timezone: detectTimeZone() },
  });
}

/**
 * The serialized settings for one request.
 *
 * Memoised with React's `cache` so the layout, the page and any action in the
 * same request share one read. Mutations still go straight to the database — a
 * per-request cache cannot hide a write from the next render.
 */
export const getSettingsRecord = cache(async (userId: string): Promise<SettingsRecord> => {
  const settings = await getSettings(userId);
  return {
    theme: settings.theme as ThemePreference,
    timezone: settings.timezone,
    weekStartsOn: settings.weekStartsOn,
    nickname: settings.nickname ?? null,
    avatarId: settings.avatarId,
    fontScale: settings.fontScale as FontScale,
    navMode: (settings.navMode === "rail" ? "rail" : "expanded") as NavMode,
    reminderHour: settings.reminderHour,
    dataToolsEnabled: settings.dataToolsEnabled,
  };
});

export async function updateSettings(
  userId: string,
  values: {
    theme?: ThemePreference;
    timezone?: string;
    weekStartsOn?: number;
    nickname?: string | null;
    avatarId?: string;
    fontScale?: FontScale;
    navMode?: NavMode;
    reminderHour?: number;
    dataToolsEnabled?: boolean;
  },
) {
  await getSettings(userId);
  const data: Prisma.SettingsUpdateInput = {};
  if (values.theme !== undefined) data.theme = values.theme;
  if (values.timezone !== undefined) data.timezone = values.timezone;
  if (values.weekStartsOn !== undefined) data.weekStartsOn = values.weekStartsOn;
  if (values.nickname !== undefined) data.nickname = values.nickname;
  if (values.avatarId !== undefined) data.avatarId = values.avatarId;
  if (values.fontScale !== undefined) data.fontScale = values.fontScale;
  if (values.navMode !== undefined) data.navMode = values.navMode;
  if (values.reminderHour !== undefined) data.reminderHour = values.reminderHour;
  if (values.dataToolsEnabled !== undefined) data.dataToolsEnabled = values.dataToolsEnabled;

  return prisma.settings.update({ where: { userId }, data });
}
