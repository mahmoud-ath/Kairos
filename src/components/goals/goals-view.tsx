"use client";

import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  MoreHorizontal,
  Pencil,
  Plus,
  Target,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { GoalDeleteDialog } from "@/components/goals/goal-delete-dialog";
import { GoalProgressBar } from "@/components/goals/goal-progress";
import { GoalDialog } from "@/components/goals/goal-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  filterGoals,
  goalPath,
  goalStatus,
  GOAL_SORTS,
  sortGoals,
  summarizeGoals,
  type GoalSort,
  type GoalStatus,
} from "@/lib/goals";
import { cn } from "@/lib/utils";
import type { GoalDTO } from "@/types/kairos";
import { archiveGoalAction, completeGoalAction } from "@/server/actions/goals";

const FILTER_LABEL: Record<GoalStatus, string> = {
  active: "Active",
  completed: "Completed",
  archived: "Archived",
};

const FILTER_ORDER: readonly GoalStatus[] = ["active", "completed", "archived"];

const SORT_LABEL: Record<GoalSort, string> = {
  default: "Default order",
  progress: "Progress",
  name: "Name",
  newest: "Newest",
};

/**
 * The Goals page: the goals themselves, how far along each one is, and the
 * filter/sort bar to find the one you mean.
 *
 * A goal is not a list of its own — its tasks live in Today, All Tasks and the
 * category views like any other task. This page is where a goal is created,
 * renamed and archived; clicking a card opens its own detail page. The weight
 * that biases Magic Task is edited on the Magic Task page, next to the draw it
 * affects.
 */
export function GoalsView({ goals }: { goals: GoalDTO[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<GoalDTO | null>(null);
  const [deleting, setDeleting] = useState<GoalDTO | null>(null);
  const [statusFilter, setStatusFilter] = useState<GoalStatus>("active");
  const [sort, setSort] = useState<GoalSort>("default");
  const [busyId, setBusyId] = useState<string | null>(null);

  const summary = summarizeGoals(goals);
  const visible = sortGoals(filterGoals(goals, statusFilter), sort);

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function handleArchive(goal: GoalDTO) {
    setBusyId(goal.id);
    const result = await archiveGoalAction({ id: goal.id, archived: !goal.archived });
    setBusyId(null);
    if (!result.ok) {
      toast.error("Couldn't update the goal", { description: result.error });
      return;
    }
    toast.success(goal.archived ? "Goal restored" : "Goal archived");
    refresh();
  }

  async function handleComplete(goal: GoalDTO) {
    setBusyId(goal.id);
    const result = await completeGoalAction({ id: goal.id });
    setBusyId(null);
    if (!result.ok) {
      toast.error("Couldn't complete the goal", { description: result.error });
      return;
    }
    const completed = result.data?.completed ?? 0;
    toast.success(
      completed > 0
        ? `Goal achieved · ${completed} task${completed === 1 ? "" : "s"} completed`
        : "Goal already achieved",
    );
    refresh();
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6 sm:px-6 lg:py-10">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-base font-semibold tracking-tight">Goals</h1>
          <p className="max-w-prose text-sm text-muted-foreground">
            A goal is what a set of tasks is for. Attach tasks and habits to it here, then
            adjust how strongly it pulls{" "}
            <Link href="/magic" prefetch={false} className="font-medium text-foreground underline">
              Magic Task
            </Link>{" "}
            from the weights panel there.
          </p>
        </div>
        <Button size="sm" className="h-8" onClick={() => setCreating(true)}>
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          New goal
        </Button>
      </header>

      {goals.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-14 text-center">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-muted">
            <Target className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">No goals yet</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Add a goal and attach tasks to it. Its weight — set in Magic Task — decides how
              often that work comes up in the draw.
            </p>
          </div>
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            New goal
          </Button>
        </div>
      ) : (
        <>
          {/* Summary KPI strip */}
          <section
            aria-label="Goal summary"
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          >
            <SummaryTile label="Active goals" value={summary.active} />
            <SummaryTile label="Achieved" value={summary.completed} />
            <SummaryTile label="Open tasks" value={summary.openTasks} />
            <SummaryTile
              label="Overall progress"
              value={`${summary.percent}%`}
              hint={`${summary.completedTasks}/${summary.totalTasks} done`}
            />
          </section>

          {/* Filter & sort bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Filter goals by status"
              className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5"
            >
              {FILTER_ORDER.map((status) => {
                const active = statusFilter === status;
                return (
                  <button
                    key={status}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(status)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      active
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {FILTER_LABEL[status]}
                    <span className="tabular-nums text-[11px] text-muted-foreground">
                      {summary[status]}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="ml-auto flex items-center gap-1.5">
              <label htmlFor="goal-sort" className="text-xs text-muted-foreground">
                Sort
              </label>
              <select
                id="goal-sort"
                aria-label="Sort goals"
                value={sort}
                onChange={(event) => setSort(event.target.value as GoalSort)}
                className="h-8 rounded-md border border-border bg-background px-2 text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {GOAL_SORTS.map((option) => (
                  <option key={option} value={option}>
                    {SORT_LABEL[option]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-12 text-center">
              <p className="text-sm font-medium">No {FILTER_LABEL[statusFilter].toLowerCase()} goals</p>
              <p className="max-w-sm text-xs text-muted-foreground">
                {statusFilter === "active"
                  ? "Everything here is finished or archived. Start a new goal to keep moving."
                  : statusFilter === "completed"
                    ? "A goal is achieved when all of its tasks are done. Finish one to see it here."
                    : "Archived goals stay out of the way until you bring them back."}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {FILTER_ORDER.filter(
                  (status) => status !== statusFilter && summary[status] > 0,
                ).map((status) => (
                  <Button
                    key={status}
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => setStatusFilter(status)}
                  >
                    Show {FILTER_LABEL[status].toLowerCase()}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {visible.map((goal, index) => {
                const status = goalStatus(goal);
                return (
                  <li
                    key={goal.id}
                    className={cn(
                      "group/goal animate-fade-up relative flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-sm transition-colors hover:border-primary/40",
                      index === 1 && "animate-delay-1",
                      index === 2 && "animate-delay-2",
                      index >= 3 && "animate-delay-3",
                    )}
                  >
                    {/* Stretched link: the whole card opens the goal's own page. */}
                    <Link
                      href={goalPath(goal.slug)}
                      prefetch={false}
                      aria-label={`Open goal ${goal.name}`}
                      className="absolute inset-0 z-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />

                    <div className="pointer-events-none relative z-10 flex flex-col gap-3">
                      <div className="flex items-start gap-3 pr-7">
                        <span
                          aria-hidden="true"
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg"
                          style={{ backgroundColor: `${goal.color}22`, color: goal.color }}
                        >
                          <Target className="h-4 w-4" />
                        </span>

                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <h2 className="min-w-0 truncate text-sm font-semibold tracking-tight">
                              {goal.name}
                            </h2>
                            {status === "completed" ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                Achieved
                              </span>
                            ) : status === "archived" ? (
                              <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                Archived
                              </span>
                            ) : null}
                          </div>
                          {goal.description ? (
                            <p className="line-clamp-2 text-xs text-muted-foreground">
                              {goal.description}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <GoalProgressBar goal={goal} />
                    </div>

                    <div className="absolute right-2.5 top-2.5 z-20">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 shrink-0 text-muted-foreground opacity-0 focus-visible:opacity-100 group-hover/goal:opacity-100 data-[state=open]:opacity-100"
                            aria-label={`Goal options for ${goal.name}`}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuItem
                            onSelect={() =>
                              router.push(`${goalPath(goal.slug)}?add=task`)
                            }
                          >
                            <Plus className="mr-2 h-4 w-4" />
                            Add task
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setEditing(goal)}>
                            <Pencil className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={
                              busyId === goal.id ||
                              status === "completed" ||
                              goal.openTaskCount === 0
                            }
                            onSelect={() => void handleComplete(goal)}
                          >
                            <CheckCircle2 className="mr-2 h-4 w-4" />
                            Mark complete
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={busyId === goal.id}
                            onSelect={() => void handleArchive(goal)}
                          >
                            {goal.archived ? (
                              <>
                                <ArchiveRestore className="mr-2 h-4 w-4" />
                                Unarchive
                              </>
                            ) : (
                              <>
                                <Archive className="mr-2 h-4 w-4" />
                                Archive
                              </>
                            )}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onSelect={() => setDeleting(goal)}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <GoalDialog open={creating} onOpenChange={setCreating} />
      {editing ? (
        <GoalDialog
          open={Boolean(editing)}
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
          goal={editing}
        />
      ) : null}
      {deleting ? (
        <GoalDeleteDialog
          open={Boolean(deleting)}
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          goal={deleting}
        />
      ) : null}
    </div>
  );
}

function SummaryTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-border bg-card px-3 py-2.5 shadow-sm">
      <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <span className="text-lg font-semibold leading-tight tabular-nums">{value}</span>
      {hint ? <span className="text-[11px] tabular-nums text-muted-foreground">{hint}</span> : null}
    </div>
  );
}
