"use client";

import {
  ChartNoAxesColumn,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Search,
  Settings,
  Sun,
  SunMoon,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useAppData, useSearch } from "@/components/app-data";
import { AvatarArt } from "@/components/layout/avatar";
import { ShortcutTrigger } from "@/components/layout/shortcut-provider";
import { TaskTransferMenu } from "@/components/layout/task-transfer-menu";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SEARCH_INPUT_ID, THEME_LABELS } from "@/lib/constants";
import { displayName } from "@/lib/profile";
import { cn } from "@/lib/utils";
import type { ThemePreference } from "@/types/kairos";
import { signOutAction } from "@/server/actions/auth";
import { updateSettingsAction } from "@/server/actions/settings";

const THEME_OPTIONS: { value: ThemePreference; Icon: typeof Sun }[] = [
  { value: "light", Icon: Sun },
  { value: "dark", Icon: Moon },
  { value: "system", Icon: Monitor },
];

/**
 * The views that list tasks and therefore read the top bar's filter box: Today,
 * All Tasks, Completed and a category page. Everything else (Goals, Magic Task,
 * Habits, Notes, Statistics, Settings) has no task list to filter — the box is
 * left out instead of sitting there doing nothing. Notes carries its own search
 * inside the page.
 */
function isTaskView(pathname: string): boolean {
  return (
    pathname === "/today" ||
    pathname === "/tasks" ||
    pathname === "/completed" ||
    pathname.startsWith("/categories/")
  );
}

/**
 * An icon-only destination with a labelled tooltip that names its shortcut.
 *
 * Settings lives here (reachable from every view); the label + shortcut in the
 * tooltip keeps the icon from being a guess.
 */
function TopbarLink({
  href,
  label,
  shortcut,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  shortcut: string;
  icon: typeof Settings;
  active: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          href={href}
          // The workspace routes are dynamic: a prefetch is a full server render.
          prefetch={false}
          aria-label={`${label} (${shortcut})`}
          aria-current={active ? "page" : undefined}
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon" }),
            "h-8 w-8 rounded-lg text-muted-foreground",
            active && "bg-accent text-foreground",
          )}
        >
          <Icon className="h-4 w-4" />
        </Link>
      </TooltipTrigger>
      <TooltipContent>
        {label} ({shortcut})
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * The workspace top bar: greeting, the filter box for the current page, the
 * page-level tools, the Settings shortcut, the theme switch and the account
 * menu.
 *
 * The sidebar footer became this bar's controls (theme, Settings, sign out in
 * the account menu), while Statistics stays a green button in the sidebar.
 *
 * Two clusters: the left holds the greeting and the filter box side by side (the
 * box grows into the free space instead of floating mid-bar), the right groups
 * the controls — theme, tool pill, destinations, account — with dividers between
 * the groups. Controls that need a mouse or a keyboard (theme switch, shortcut
 * pill) collapse below `sm`; their actions stay reachable from the account menu,
 * which also repeats Statistics, the theme choice and sign out so nothing is
 * lost on a phone.
 *
 * It spans the main column at every size — below `lg` it is also the only place
 * the navigation drawer can be opened from.
 */
export function AppTopbar({ onOpenNav }: { onOpenNav?: () => void }) {
  const { settings, email, authEnabled } = useAppData();
  const { query, setQuery, clear } = useSearch();
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  // `next-themes` knows the theme only in the browser, so the radio group waits
  // for mount instead of rendering a selection that hydration would change.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const name = displayName(settings.nickname, email);
  // Only task views show the filter box (see `isTaskView`).
  const showSearch = isTaskView(pathname);

  /**
   * The toggle already applied the theme; storing it means the choice follows
   * the account into another browser instead of living only in this one.
   */
  async function persistTheme(next: ThemePreference) {
    const result = await updateSettingsAction({ theme: next });
    if (!result.ok) {
      toast.error("Couldn't save the theme", { description: result.error });
    }
  }

  /** Theme picked from the account menu (the only theme control below `sm`). */
  function chooseTheme(next: ThemePreference) {
    setTheme(next);
    void persistTheme(next);
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-4">
      {onOpenNav ? (
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0 lg:hidden"
          aria-label="Open navigation"
          onClick={onOpenNav}
        >
          <Menu className="h-5 w-5" />
        </Button>
      ) : null}

      {/* Left cluster — greeting and filter box sit together, so the box starts
          right after the greeting and grows into the free space. The box is only
          rendered on task views; elsewhere the greeting stands alone. */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <p className="hidden shrink-0 truncate text-sm text-muted-foreground md:block md:max-w-[11rem]">
          Welcome back, <span className="font-medium text-foreground">{name}</span>
        </p>

        {showSearch ? (
          <div className="relative min-w-0 flex-1 md:max-w-xl">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id={SEARCH_INPUT_ID}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") clear();
              }}
              placeholder="Filter tasks on this page…"
              aria-label="Filter tasks on this page"
              className={cn("h-9 pl-9", query ? "pr-9" : "pr-16")}
            />
            {query ? (
              <button
                type="button"
                onClick={clear}
                aria-label="Clear filter"
                className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-border bg-muted px-1.5 font-sans text-[10px] font-medium leading-4 text-muted-foreground sm:block"
              >
                ⌘K
              </kbd>
            )}
          </div>
        ) : null}
      </div>

      {/* Right cluster — grouped controls, with dividers between the groups. */}
      <div className="flex shrink-0 items-center gap-2">
        {/* Theme — Light / Dark / System. The account menu repeats it below sm. */}
        <ThemeToggle
          className="hidden rounded-lg sm:flex"
          onChange={(next) => void persistTheme(next)}
        />

        {/* Tools in one pill: keyboard shortcuts, plus the opt-in transfer menu. */}
        <div className="hidden items-center gap-0.5 rounded-lg border border-border/80 bg-muted/40 p-0.5 sm:flex">
          <ShortcutTrigger className="h-8 rounded-lg" />
          {settings.dataToolsEnabled ? <TaskTransferMenu /> : null}
        </div>

        <span aria-hidden="true" className="hidden h-6 w-px bg-border sm:block" />

        {/* Settings lives in the top bar; Statistics is the sidebar's green button. */}
        <div className="flex items-center gap-0.5">
          <TopbarLink
            href="/settings"
            label="Settings"
            shortcut="Shift+I"
            icon={Settings}
            active={pathname === "/settings"}
          />
        </div>

        <span aria-hidden="true" className="h-6 w-px bg-border" />

        {/* The span keeps the tooltip and the menu trigger off one element. */}
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex">
              <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="rounded-full"
                    aria-label={`Account & settings for ${name}`}
                  >
                    <AvatarArt
                      avatarId={settings.avatarId}
                      className="h-8 w-8 ring-1 ring-border"
                      glyphClassName="text-sm"
                    />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="flex flex-col gap-0.5">
                    <span className="truncate text-sm font-medium">{name}</span>
                    <span className="truncate text-xs font-normal text-muted-foreground">
                      {email ?? "Local workspace"}
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/statistics" prefetch={false}>
                      <ChartNoAxesColumn />
                      Statistics
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/settings#profile" prefetch={false}>
                      <Settings />
                      Profile &amp; settings
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <SunMoon className="mr-2 h-4 w-4" />
                      Theme
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      <DropdownMenuRadioGroup value={mounted ? theme : undefined}>
                        {THEME_OPTIONS.map(({ value, Icon }) => (
                          <DropdownMenuRadioItem
                            key={value}
                            value={value}
                            onSelect={() => chooseTheme(value)}
                          >
                            <Icon className="mr-2 h-4 w-4" />
                            {THEME_LABELS[value]}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  {authEnabled && email ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onSelect={() => {
                          void signOutAction();
                        }}
                      >
                        <LogOut />
                        Sign out
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          </TooltipTrigger>
          <TooltipContent>Account &amp; settings</TooltipContent>
        </Tooltip>
      </div>
    </header>
  );
}
