import { FontScalePicker } from "@/components/settings/font-scale-picker";
import { ThemePicker } from "@/components/settings/theme-picker";
import type { SettingsDTO } from "@/types/kairos";

/**
 * Appearance — theme and text size — as its own Settings section.
 *
 * It used to live inside the Profile card; splitting it gives the Appearance
 * tab a single job instead of being buried under the avatar picker.
 */
export function AppearancePanel({ settings }: { settings: SettingsDTO }) {
  return (
    <section
      id="appearance"
      className="flex flex-col gap-4 rounded-lg border border-border bg-card px-4 py-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Appearance</h2>
          <p className="text-xs text-muted-foreground">
            Theme and text size. Saved to your account.
          </p>
        </div>
      </div>

      <ThemePicker />

      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium">Text size</p>
        <FontScalePicker value={settings.fontScale} />
        <p className="text-xs text-muted-foreground">
          Scales the whole interface, not just text.
        </p>
      </div>
    </section>
  );
}
