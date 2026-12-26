"use client";

import { PanelLeft, PanelLeftClose } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import type { NavMode } from "@/types/kairos";
import { updateSettingsAction } from "@/server/actions/settings";

const OPTIONS: { value: NavMode; label: string; hint: string; Icon: typeof PanelLeft }[] = [
  {
    value: "expanded",
    label: "Expanded sidebar",
    hint: "Views with their labels, counts and the categories list.",
    Icon: PanelLeft,
  },
  {
    value: "rail",
    label: "Compact rail",
    hint: "One column of icons with tooltips, so tasks get the width.",
    Icon: PanelLeftClose,
  },
];

/**
 * Settings → Layout & navigation.
 *
 * The choice is stored on the account (`Settings.navMode`), so it follows the
 * person to another browser instead of living in one browser's storage. Narrow
 * screens always use the drawer, whatever is chosen here.
 */
export function LayoutPanel({ navMode }: { navMode: NavMode }) {
  const router = useRouter();
  const [mode, setMode] = useState<NavMode>(navMode);
  const [saving, setSaving] = useState<NavMode | null>(null);

  useEffect(() => {
    setMode(navMode);
  }, [navMode]);

  async function choose(next: NavMode) {
    if (next === mode || saving) return;
    const previous = mode;
    setMode(next);
    setSaving(next);
    const result = await updateSettingsAction({ navMode: next });
    setSaving(null);
    if (!result.ok) {
      setMode(previous);
      toast.error("Couldn't save the layout", { description: result.error });
      return;
    }
    router.refresh();
  }

  return (
    <section
      id="layout"
      className="flex scroll-mt-20 flex-col gap-4 rounded-lg border border-border bg-card px-4 py-4"
    >
      <div>
        <h2 className="text-sm font-semibold">Layout &amp; navigation</h2>
        <p className="text-xs text-muted-foreground">
          How the sidebar is shown on wide screens. Saved to your account.
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label="Sidebar layout"
        className="grid gap-3 sm:grid-cols-2"
      >
        {OPTIONS.map(({ value, label, hint, Icon }) => {
          const active = mode === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={saving !== null}
              onClick={() => void choose(value)}
              className={cn(
                "flex items-start gap-3 rounded-lg border px-3 py-3 text-left transition-colors disabled:opacity-70",
                active
                  ? "border-primary/60 bg-primary/5"
                  : "border-border hover:bg-accent",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid h-8 w-8 shrink-0 place-items-center rounded-md border",
                  active
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border text-muted-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium">{label}</span>
                <span className="text-xs text-muted-foreground">{hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        The compact rail keeps the same views, categories and Statistics link — as icons with
        tooltips. On small screens the navigation stays a drawer either way.
      </p>
    </section>
  );
}
