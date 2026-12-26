"use client";

import { ArrowUp, Loader2, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { CategorySelect, GoalSelect } from "@/components/tasks/selects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TITLE_MAX_LENGTH } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { ActionResult, CategoryDTO, GoalDTO, TaskDTO } from "@/types/kairos";

export type QuickAddValues = {
  title: string;
  scheduledDate: string | null;
  categoryId: string | null;
  goalId: string | null;
};

/**
 * Create a task from the top of any view.
 *
 * Pressing Enter still submits, which is how the field is normally used; the
 * button exists for touch screens and for anyone who expects to see one. Both
 * paths run the same `onSubmit`, so the two can never drift apart.
 *
 * The view supplies the defaults: a category page defaults to that category and
 * Today defaults the planned date to today.
 */
export function QuickAdd({
  categories,
  goals,
  defaultCategoryId,
  defaultGoalId,
  defaultScheduledDate,
  onSubmit,
  onCreateCategory,
  onCreateGoal,
  className,
}: {
  categories: readonly CategoryDTO[];
  goals: readonly GoalDTO[];
  defaultCategoryId: string | null;
  defaultGoalId: string | null;
  defaultScheduledDate: string | null;
  onSubmit: (values: QuickAddValues) => Promise<ActionResult<TaskDTO>>;
  onCreateCategory: (name: string) => Promise<CategoryDTO | null>;
  onCreateGoal: (name: string) => Promise<GoalDTO | null>;
  className?: string;
}) {
  const [title, setTitle] = useState("");
  const [scheduledDate, setScheduledDate] = useState<string | null>(defaultScheduledDate);
  const [categoryId, setCategoryId] = useState<string | null>(defaultCategoryId);
  const [goalId, setGoalId] = useState<string | null>(defaultGoalId);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep the per-view defaults when navigating between views.
  useEffect(() => {
    setScheduledDate(defaultScheduledDate);
    setCategoryId(defaultCategoryId);
    setGoalId(defaultGoalId);
  }, [defaultScheduledDate, defaultCategoryId, defaultGoalId]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    setSaving(true);
    setError(null);
    const result = await onSubmit({ title: trimmed, scheduledDate, categoryId, goalId });
    setSaving(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    setTitle("");
    inputRef.current?.focus();
  }

  return (
    <form onSubmit={handleSubmit} className={cn("flex flex-col gap-2", className)}>
      <div className="relative">
        <Plus
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          ref={inputRef}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="What needs to be done?"
          aria-label="New task title"
          maxLength={TITLE_MAX_LENGTH}
          className={cn(
            "h-11 rounded-xl bg-card pl-9 pr-12 text-base shadow-sm focus-visible:ring-1 md:text-sm",
            saving && "opacity-60",
          )}
        />
        <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center">
          <Button
            type="submit"
            size="icon"
            className="h-8 w-8 rounded-lg"
            aria-label="Add task"
            title="Add task"
            disabled={saving || title.trim().length === 0}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUp className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      <div className="grid gap-2 rounded-xl border border-border bg-card p-3 shadow-sm sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor="quick-add-date"
            className="text-[11px] font-medium text-muted-foreground"
          >
            Planned date
          </label>
          <Input
            id="quick-add-date"
            type="date"
            value={scheduledDate ?? ""}
            onChange={(event) => setScheduledDate(event.target.value || null)}
            className="h-9 text-xs"
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[11px] font-medium text-muted-foreground">Category</span>
          <CategorySelect
            compact
            value={categoryId}
            onChange={setCategoryId}
            categories={categories}
            onCreate={onCreateCategory}
            className="h-9 w-full text-xs"
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[11px] font-medium text-muted-foreground">Goal</span>
          <GoalSelect
            compact
            value={goalId}
            onChange={setGoalId}
            goals={goals}
            onCreate={onCreateGoal}
            className="h-9 w-full text-xs"
          />
        </div>
      </div>

      {error ? (
        <p role="alert" className="px-1 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
