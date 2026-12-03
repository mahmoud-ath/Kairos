"use client";

import {
  ChartNoAxesColumn,
  LogOut,
  MoreHorizontal,
  Pencil,
  Plus,
  Settings,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, startTransition } from "react";
import { toast } from "sonner";

import { useAppData } from "@/components/app-data";
import { CategoryDeleteDialog } from "@/components/categories/category-delete-dialog";
import { CategoryDialog } from "@/components/categories/category-dialog";
import { KairosLogo } from "@/components/layout/kairos-logo";
import { NAV_ITEMS } from "@/components/layout/nav-items";
import { ThemeToggle } from "@/components/layout/theme-toggle";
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
import type { CategoryDTO, ThemePreference } from "@/types/kairos";
import { signOutAction } from "@/server/actions/auth";
import { updateSettingsAction } from "@/server/actions/settings";
import { createCategoryAction } from "@/server/actions/taxonomy";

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
        "group/category flex items-center gap-1 rounded-md pr-1 transition-colors",
        isOver && "bg-primary/10 ring-1 ring-primary/40",
        active && "bg-sidebar-accent",
      )}
    >
      <Link
        href={href}
        onClick={onNavigate}
        // No prefetch: every workspace route is dynamic, so a prefetch is a full
        // server render (settings, categories, counters) against a remote
        // database. See the note on the main nav below.
        prefetch={false}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-sidebar-accent focus-visible:bg-sidebar-accent"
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
        className="mt-1 flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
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

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { categories, counts, authEnabled } = useAppData();
  const pathname = usePathname();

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

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2.5 px-4 py-4">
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
      <nav aria-label="Views" className="flex flex-col gap-0.5 px-3 pb-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          const count = item.countKey ? counts[item.countKey] : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
                active && "bg-sidebar-accent font-medium text-foreground",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
              {count > 0 ? (
                <span className="ml-auto shrink-0 text-xs tabular-nums">{count}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
        <div className="flex items-center justify-between px-2 pb-1 pt-3">
          <h2 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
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

      <div className="border-t border-sidebar-border px-3 py-3">
        <div className="flex flex-col gap-0.5">
          <Link
            href="/statistics"
            onClick={onNavigate}
            prefetch={false}
            aria-current={pathname === "/statistics" ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
              pathname === "/statistics" && "bg-sidebar-accent font-medium text-foreground",
            )}
          >
            <ChartNoAxesColumn className="h-4 w-4" />
            Statistics
          </Link>
          <Link
            href="/settings"
            onClick={onNavigate}
            prefetch={false}
            aria-current={pathname === "/settings" ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
              pathname === "/settings" && "bg-sidebar-accent font-medium text-foreground",
            )}
          >
            <Settings className="h-4 w-4" />
            Settings
          </Link>
        </div>
        <div className="mt-3 flex items-center justify-between px-1">
          <span className="text-[11px] text-muted-foreground">Theme</span>
          <ThemeToggle onChange={(next) => void persistTheme(next)} />
        </div>

        {authEnabled ? (
          <form action={signOutAction} className="mt-2">
            <button
              type="submit"
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
