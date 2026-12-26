"use client";

import { useEffect, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export type SettingsTab = {
  id: string;
  label: string;
  content: ReactNode;
};

/**
 * Settings as sections, not a long scroll.
 *
 * The page used to be one tall stack of cards that had to be scrolled end to
 * end to find anything. Each group now has its own tab: the rail on the left on
 * wide screens, the pill row under the top bar on narrow ones. Only the open
 * section is rendered, so every setting is one click away and nothing depends on
 * scrolling to be reached.
 *
 * The open section is mirrored into `?section=` with `history.replaceState`, so
 * the address stays shareable and a reload keeps the reader where they were —
 * without a server round trip on every switch.
 */
export function SettingsTabs({
  tabs,
  initial,
}: {
  tabs: readonly SettingsTab[];
  initial: string;
}) {
  const [active, setActive] = useState(
    tabs.some((tab) => tab.id === initial) ? initial : (tabs[0]?.id ?? ""),
  );
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0];

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("section") === active) return;
    url.searchParams.set("section", active);
    window.history.replaceState(null, "", `${url.pathname}?${url.searchParams.toString()}`);
  }, [active]);

  if (!current) return null;

  return (
    <div className="lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start lg:gap-8">
      {/* Narrow screens: a pill row that sticks under the top bar. */}
      <nav
        aria-label="Settings sections"
        role="tablist"
        className="no-scrollbar sticky top-14 z-20 -mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-border bg-background/95 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:-mx-6 sm:px-6 lg:hidden"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === active}
            onClick={() => setActive(tab.id)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1 text-xs transition-colors",
              tab.id === active
                ? "border-primary/40 bg-primary/10 font-medium text-foreground"
                : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Wide screens: the rail stays put while the open section sits beside it. */}
      <nav
        aria-label="Settings sections"
        role="tablist"
        aria-orientation="vertical"
        className="hidden lg:block"
      >
        <div className="sticky top-20 flex flex-col gap-0.5">
          <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
            Settings
          </p>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={tab.id === active}
              onClick={() => setActive(tab.id)}
              className={cn(
                "rounded-md px-2 py-1.5 text-left text-sm transition-colors",
                tab.id === active
                  ? "bg-sidebar-accent font-medium text-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </nav>

      <div
        role="tabpanel"
        aria-label={current.label}
        className="flex min-w-0 flex-col gap-4"
      >
        {current.content}
      </div>
    </div>
  );
}
