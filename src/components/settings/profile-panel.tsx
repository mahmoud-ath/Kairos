import { LogOut } from "lucide-react";

import { ProfileForm } from "@/components/settings/profile-form";
import { Button } from "@/components/ui/button";
import type { SettingsDTO } from "@/types/kairos";
import { signOutAction } from "@/server/actions/auth";

/**
 * Who you are and how you are greeted (appearance has its own section).
 *
 * A Server Component: the interactive profile form is the only client island,
 * so the identity itself never has to ship as JavaScript.
 */
export function ProfilePanel({
  settings,
  email,
  authEnabled,
  completedCount,
}: {
  settings: SettingsDTO;
  email: string | null;
  authEnabled: boolean;
  /** Lifetime completed tasks, which is what unlocks avatars. */
  completedCount: number;
}) {
  return (
    <section
      id="profile"
      className="flex scroll-mt-20 flex-col gap-5 rounded-lg border border-border bg-card px-4 py-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Profile</h2>
          <p className="text-xs text-muted-foreground">
            Your nickname, avatar and password.
          </p>
        </div>

        {authEnabled && email ? (
          <form action={signOutAction}>
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </Button>
          </form>
        ) : null}
      </div>

      <ProfileForm
        settings={settings}
        email={email}
        authEnabled={authEnabled}
        completedCount={completedCount}
      />
    </section>
  );
}
