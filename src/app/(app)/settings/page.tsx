import type { Metadata } from "next";

import { AppearancePanel } from "@/components/settings/appearance-panel";
import { BackupPanel } from "@/components/settings/backup-panel";
import { DangerZonePanel } from "@/components/settings/danger-zone-panel";
import { LayoutPanel } from "@/components/settings/layout-panel";
import { NotificationsPanel } from "@/components/settings/notifications-panel";
import { PreferencesForm } from "@/components/settings/preferences-form";
import { ProfilePanel } from "@/components/settings/profile-panel";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { TaxonomyManager } from "@/components/settings/taxonomy-manager";
import { isAuthDisabled } from "@/server/auth";
import { getRequestContext } from "@/server/context";
import { scopedPrisma } from "@/server/db";
import { countCompletions } from "@/server/services/profile";
import { countDevices, vapidConfig } from "@/server/services/push";
import { listCategories } from "@/server/services/taxonomy";
import { viewMetadata } from "@/lib/site";

export const metadata: Metadata = viewMetadata({
  title: "Settings",
  description:
    "Kairos preferences: theme, timezone, first day of the week, notifications, categories, JSON backup export and import, and reset.",
  path: "/settings",
});

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  const params = await searchParams;
  // The layout already built the context for this request, so this reuses that
  // read rather than fetching the settings row a second time.
  const { userId, email, settings } = await getRequestContext();
  const prisma = scopedPrisma(userId);
  const [categories, taskCount, completedCount, deviceCount, categoryCounts] = await Promise.all([
    listCategories(userId),
    // Generated habit instances are not part of the task list, so they are not
    // part of the number the backup panel reports either.
    prisma.task.count({ where: { parentId: null, habitId: null } }),
    countCompletions(userId),
    countDevices(userId),
    // What the export dialog offers to narrow to: unfinished work per category.
    prisma.task.groupBy({
      by: ["categoryId", "status"],
      where: { parentId: null, habitId: null },
      _count: { _all: true },
    }),
  ]);

  const openByCategory: Record<string, number> = {};
  let openTaskCount = 0;
  for (const row of categoryCounts) {
    if (row.status !== "TODO") continue;
    openTaskCount += row._count._all;
    if (row.categoryId) openByCategory[row.categoryId] = row._count._all;
  }

  // Only the public half of the VAPID pair reaches the browser, and only when
  // both halves are present and well formed — otherwise the panel explains that
  // the deployment is missing its keys instead of offering a button that cannot
  // work.
  const vapid = vapidConfig();

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 sm:px-6 lg:py-10">
      <h1 className="text-base font-semibold tracking-tight">Settings</h1>

      {/* Sections as tabs (rail on wide screens, pills on narrow ones): only the
          open section is rendered, so nothing depends on scrolling the page to
          be reached. `?section=` keeps the choice shareable and reload-safe. */}
      <SettingsTabs
        initial={params.section ?? "profile"}
        tabs={[
          {
            id: "profile",
            label: "Profile",
            content: (
              <ProfilePanel
                settings={settings}
                email={email}
                authEnabled={!isAuthDisabled()}
                completedCount={completedCount}
              />
            ),
          },
          {
            id: "appearance",
            label: "Appearance",
            content: <AppearancePanel settings={settings} />,
          },
          {
            id: "layout",
            label: "Layout & navigation",
            content: <LayoutPanel navMode={settings.navMode} />,
          },
          {
            id: "preferences",
            label: "Dates & header",
            content: <PreferencesForm settings={settings} />,
          },
          {
            id: "notifications",
            label: "Notifications",
            content: (
              <NotificationsPanel
                publicKey={vapid?.publicKey ?? null}
                deviceCount={deviceCount}
                reminderHour={settings.reminderHour}
                timeZone={settings.timezone}
              />
            ),
          },
          {
            id: "categories",
            label: "Categories",
            content: <TaxonomyManager categories={categories} />,
          },
          {
            id: "backup",
            label: "Backup & data",
            content: (
              <BackupPanel
                categories={categories}
                exportCounts={{ total: taskCount, open: openTaskCount, openByCategory }}
              />
            ),
          },
          {
            id: "danger",
            label: "Danger zone",
            content: <DangerZonePanel taskCount={taskCount} />,
          },
        ]}
      />
    </div>
  );
}
