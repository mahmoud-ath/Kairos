"use client";

import {
  ChartNoAxesColumn,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, startTransition } from "react";
import { toast } from "sonner";

import { useAppData } from "@/components/app-data";
import { CategoryDeleteDialog } from "@/components/categories/category-delete-dialog";
import { CategoryDialog } from "@/components/categories/category-dialog";
import { KairosLogo } from "@/components/layout/kairos-logo";
import { NAV_ITEMS } from "@/components/layout/nav-items";
import { CategoryGlyph } from "@/components/taxonomy/category-glyph";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useDroppable } from "@dnd-kit/core";
import { categoryPath } from "@/lib/categories";
import { NAME_MAX_LENGTH } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { CategoryDTO } from "@/types/kairos";
import { createCategoryAction } from "@/server/actions/taxonomy";

/** The shared shape of a sidebar link: active tint, accent bar, icon, label. */
function NavLink({
  href,
  label,
  icon: Icon,
  active,
  count,
  centered = false,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  count?: number;
  /** Center the icon and label instead of aligning them to the left edge. */
  centered?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      // No prefetch: every workspace route is dynamic, so a prefetch is a full
      // server render (settings, categories, counters) against a remote
      // database. See the note on the main nav below.
      prefetch={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group/nav relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
        centered && "justify-center",
        active
          ? "bg-sidebar-accent font-medium text-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary transition-opacity",
          active ? "opacity-100" : "opacity-0",
        )}
      />
      <Icon
        className={cn(
          "h-4 w-4 shrink-0 transition-colors",
          active ? "text-primary" : "text-muted-foreground group-hover/nav:text-foreground",
        )}
      />
      <span className="truncate">{label}</span>
      {count && count > 0 ? (
        <span className="ml-auto shrink-0 text-xs tabular-nums">{count}</span>
      ) : null}
    </Link>
  );
}

function CategoryRow({
  category,
  active,
  onNavigate,
}: {
  category: CategoryDTO;
  active: boolean;
  onNavigate?: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `category:${category.id}` });
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Readable address (`/categories/work`), not the database id.
  const href = categoryPath(category.slug);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "group/category relative flex items-center gap-1 rounded-lg pr-1 transition-colors",
        isOver && "bg-primary/10 ring-1 ring-primary/40",
        active && "bg-sidebar-accent",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary transition-opacity",
          active ? "opacity-100" : "opacity-0",
        )}
      />
      <Link
        href={href}
        onClick={onNavigate}
        // No prefetch: every workspace route is dynamic, so a prefetch is a full
        // server render (settings, categories, counters) against a remote
        // database. See the note on the main nav below.
        prefetch={false}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-sidebar-accent",
          active ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
        )}
      >
        <CategoryGlyph icon={category.icon} color={category.color} className="h-3.5 w-3.5" />
        <span className="truncate">{category.name}</span>
        {category.openTaskCount > 0 ? (
          <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
            {category.openTaskCount}
          </span>
        ) : null}
      </Link>

      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              "h-6 w-6 shrink-0 opacity-0 focus-visible:opacity-100 group-hover/category:opacity-100",
              menuOpen && "opacity-100",
            )}
            aria-label={`Category options for ${category.name}`}
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-40">
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil className="mr-2 h-4 w-4" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => setDeleting(true)}
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <CategoryDialog open={editing} onOpenChange={setEditing} category={category} />
      <CategoryDeleteDialog open={deleting} onOpenChange={setDeleting} category={category} />
    </div>
  );
}

/** Inline "add category": type a name, press Enter. No dialog, no color picker. */
function QuickAddCategory() {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  // Enter and blur both fire; only the first one may create the category.
  const submitted = useRef(false);

  function startAdding() {
    submitted.current = false;
    setAdding(true);
  }

  async function submit() {
    if (submitted.current) return;
    submitted.current = true;

    const trimmed = name.trim();
    if (!trimmed) {
      setAdding(false);
      setName("");
      return;
    }

    setSaving(true);
    const result = await createCategoryAction({ name: trimmed });
    setSaving(false);
    setName("");
    setAdding(false);

    if (!result.ok) {
      toast.error("Couldn't create the category", { description: result.error });
      return;
    }

    toast.success(`Category “${result.data?.name ?? trimmed}” created`);
    // The category list lives in the app layout, so refresh the shell data too:
    // the action's own revalidation can land after the sidebar has rendered.
    startTransition(() => router.refresh());
  }

  if (!adding) {
    return (
      <button
        type="button"
        onClick={startAdding}
        className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
      >
        <Plus className="h-4 w-4" />
        Add category
      </button>
    );
  }

  return (
    <div className="mt-1 flex items-center gap-1.5 px-1">
      <Plus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <Input
        autoFocus
        value={name}
        disabled={saving}
        maxLength={NAME_MAX_LENGTH}
        placeholder="Category name"
        aria-label="New category name"
        className="h-7 text-sm"
        onChange={(event) => setName(event.target.value)}
        onBlur={() => void submit()}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void submit();
          }
          if (event.key === "Escape") {
            setName("");
            setAdding(false);
          }
        }}
      />
    </div>
  );
}

/**
 * One icon in the compact rail, with its label (and count) in a tooltip.
 *
 * The rail keeps the same active language as the full sidebar — tinted tile,
 * accent bar, primary icon — and carries the count as a small badge because
 * there is no room for a number beside a label.
 */
function RailIconLink({
  href,
  label,
  icon: Icon,
  count,
  active,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  count?: number;
  active: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          href={href}
          onClick={onNavigate}
          prefetch={false}
          aria-label={label}
          aria-current={active ? "page" : undefined}
          className={cn(
            "relative grid h-10 w-10 place-items-center rounded-lg transition-colors",
            active
              ? "bg-sidebar-accent text-foreground"
              : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary transition-opacity",
              active ? "opacity-100" : "opacity-0",
            )}
          />
          <Icon className={cn("h-4 w-4", active && "text-primary")} />
          {count && count > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-sidebar-accent px-1 text-center text-[9px] font-semibold leading-4 tabular-nums text-foreground ring-1 ring-sidebar-border">
              {count > 99 ? "99+" : count}
            </span>
          ) : null}
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right">
        {label}
        {count && count > 0 ? ` · ${count}` : ""}
      </TooltipContent>
    </Tooltip>
  );
}

/** A category glyph in the rail: droppable, so drag-to-category still works. */
function RailCategoryLink({
  category,
  active,
}: {
  category: CategoryDTO;
  active: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `category:${category.id}` });
  const href = categoryPath(category.slug);

  return (
    <div
      ref={setNodeRef}
      className={cn("rounded-lg", isOver && "bg-primary/10 ring-1 ring-primary/40")}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <Link
            href={href}
            prefetch={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative grid h-9 w-9 place-items-center rounded-lg transition-colors",
              active ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/70",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary transition-opacity",
                active ? "opacity-100" : "opacity-0",
              )}
            />
            <CategoryGlyph icon={category.icon} color={category.color} className="h-4 w-4" />
          </Link>
        </TooltipTrigger>
        <TooltipContent side="right">
          {category.name}
          {category.openTaskCount > 0 ? ` · ${category.openTaskCount}` : ""}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

/**
 * The compact rail (Settings → Layout → Compact rail):
 *
 * One column of icons with tooltips — the views, the categories, and Statistics
 * pinned at the bottom — so the task list gets the width instead of the sidebar.
 * The mobile drawer still shows the full list.
 */
export function SidebarRail({ onNavigate }: { onNavigate?: () => void }) {
  const { categories, counts } = useAppData();
  const pathname = usePathname();

  return (
    <div className="flex h-full min-h-0 flex-col items-center gap-1 py-3">
      <Link
        href="/today"
        onClick={onNavigate}
        prefetch={false}
        aria-label="Kairos"
        className="mb-1 grid h-9 w-9 shrink-0 place-items-center"
      >
        <KairosLogo className="h-6 w-6" label={null} />
      </Link>

      <nav aria-label="Views" className="flex shrink-0 flex-col items-center gap-0.5">
        {NAV_ITEMS.map((item) => (
          <RailIconLink
            key={item.href}
            href={item.href}
            label={item.label}
            icon={item.icon}
            count={item.countKey ? counts[item.countKey] : 0}
            active={pathname === item.href || (item.href === "/goals" && pathname.startsWith("/goals/"))}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      <div className="my-1 h-px w-8 shrink-0 bg-sidebar-border" aria-hidden="true" />

      <div className="sidebar-scroll flex min-h-0 flex-1 flex-col items-center gap-0.5 overflow-y-auto overscroll-contain">
        {categories.map((category) => (
          <RailCategoryLink
            key={category.id}
            category={category}
            active={
              pathname === categoryPath(category.slug) ||
              pathname === `/categories/${category.id}`
            }
          />
        ))}
      </div>

      <div className="mt-1 shrink-0 border-t border-sidebar-border pt-2">
        <RailIconLink
          href="/statistics"
          label="Statistics"
          icon={ChartNoAxesColumn}
          active={pathname === "/statistics"}
          onNavigate={onNavigate}
        />
      </div>
    </div>
  );
}

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { categories, counts } = useAppData();
  const pathname = usePathname();

  return (
    // The brand row and the views are fixed; only the categories list scrolls,
    // and it does so inside its own pane — the header and the tabs never move.
    // Settings and the theme switch live in the top bar; Statistics is pinned at
    // the bottom of the sidebar and reads like every other sidebar link.
    <div className="flex h-full min-h-0 flex-col">
      {/* Brand */}
      <div className="flex shrink-0 items-center gap-2.5 px-4 py-4">
        <KairosLogo className="h-6 w-6" label={null} />
        <p className="text-sm font-semibold tracking-tight">Kairos</p>
      </div>

      {/* Prefetching is off for every link in the shell.
          The workspace routes are dynamic, so a prefetch is a full server render:
          the app layout alone reads settings, categories, task summaries and
          habits, and each query is a round trip to PostgreSQL (~130 ms on a
          hosted database). Loading one page used to fire five of those renders at
          once, which is what exhausted Prisma's connection pool in production
          (`P2024`). Navigation still feels immediate — the route's skeleton from
          `(app)/loading.tsx` shows while the one render it needs happens. */}
      <nav aria-label="Views" className="flex shrink-0 flex-col gap-0.5 px-2.5 pb-2">
        {NAV_ITEMS.map((item) => {
          const count = item.countKey ? counts[item.countKey] : 0;
          return (
            <NavLink
              key={item.href}
              href={item.href}
              label={item.label}
              icon={item.icon}
              active={pathname === item.href || (item.href === "/goals" && pathname.startsWith("/goals/"))}
              count={count}
              onNavigate={onNavigate}
            />
          );
        })}
      </nav>

      <div className="mx-4 mb-1 h-px shrink-0 bg-sidebar-border" aria-hidden="true" />

      <div className="sidebar-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-4">
        <div className="flex items-center justify-between px-1.5 pb-1 pt-2">
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
            Categories
          </h2>
        </div>

        {categories.length === 0 ? (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            No categories yet. Add one to group your tasks.
          </p>
        ) : (
          <div className="flex flex-col gap-0.5">
            {categories.map((category) => (
              <CategoryRow
                key={category.id}
                category={category}
                active={pathname === categoryPath(category.slug) || pathname === `/categories/${category.id}`}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        )}

        <QuickAddCategory />
      </div>

      {/* Pinned below the scroll pane, so it is always one click away. It uses
          the same `NavLink` as the views above, so its background, hover and
          active state match the rest of the sidebar. */}
      <div className="shrink-0 border-t border-sidebar-border px-2.5 py-2.5">
        <NavLink
          href="/statistics"
          label="Statistics"
          icon={ChartNoAxesColumn}
          active={pathname === "/statistics"}
          centered
          onNavigate={onNavigate}
        />
      </div>
    </div>
  );
}
