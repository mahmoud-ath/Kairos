"use client";

import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Link2,
  Pencil,
  Plus,
  Repeat,
  Target,
  Unlink,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { useAppData } from "@/components/app-data";
import { GoalDialog } from "@/components/goals/goal-dialog";
import { GoalProgressBar } from "@/components/goals/goal-progress";
import { CategoryGlyph } from "@/components/taxonomy/category-glyph";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { describeHabitCadence } from "@/lib/habits";
import {
  GOAL_DESCRIPTION_MAX_LENGTH,
  goalStatus,
  type GoalStatus,
} from "@/lib/goals";
import { cn } from "@/lib/utils";
import type {
  CategoryDTO,
  GoalCandidateDTO,
  GoalDetailDTO,
  HabitDTO,
  TaskDTO,
} from "@/types/kairos";
import {
  archiveGoalAction,
  completeGoalAction,
  getGoalDetailAction,
  updateGoalAction,
} from "@/server/actions/goals";
import { updateHabitAction } from "@/server/actions/habits";
import { createTaskAction, setTaskStatusAction, updateTaskAction } from "@/server/actions/tasks";

const STATUS_LABEL: Record<GoalStatus, string> = {
  active: "Active",
  completed: "Achieved",
  archived: "Archived",
};

/**
 * The dedicated goal detail page (`/goals/<id>`).
 *
 * Its own route instead of a drawer: the goal gets the full width for its task
 * list, the "why" note, and linked habits, and the top breadcrumb takes you back
 * to all goals. Mutations reload the detail and refresh the server tree so the
 * goals page cards and sidebar stay in step.
 */
export function GoalDetailView({
  initialDetail,
  autoFocusCreate = false,
}: {
  initialDetail: GoalDetailDTO;
  /** Set by `?add=task`: focus the create-task field on load. */
  autoFocusCreate?: boolean;
}) {
  const router = useRouter();
  const { categories, goals, today } = useAppData();
  const [, startTransition] = useTransition();

  const [detail, setDetail] = useState(initialDetail);
  useEffect(() => {
    setDetail(initialDetail);
  }, [initialDetail]);

  const goalId = initialDetail.goal.id;

  const [why, setWhy] = useState(initialDetail.goal.description ?? "");
  const [savingWhy, setSavingWhy] = useState(false);

  const reload = useCallback(
    async (options?: { resetWhy?: boolean }) => {
      const result = await getGoalDetailAction({ id: goalId });
      if (!result.ok || !result.data) return;
      setDetail(result.data);
      if (options?.resetWhy) setWhy(result.data.goal.description ?? "");
    },
    [goalId],
  );

  function refresh() {
    void reload();
    startTransition(() => router.refresh());
  }

  const [newTitle, setNewTitle] = useState("");
  const [creatingTask, setCreatingTask] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const [attaching, setAttaching] = useState(false);
  const [candidateQuery, setCandidateQuery] = useState("");

  const [linkingHabit, setLinkingHabit] = useState(false);
  const [busyHabitId, setBusyHabitId] = useState<string | null>(null);

  const [busyAction, setBusyAction] = useState(false);
  const [editing, setEditing] = useState(false);

  const createInputRef = useRef<HTMLInputElement>(null);
  const autoFocusedRef = useRef(false);

  // `?add=task` lands the caret in the create-task input once.
  useEffect(() => {
    if (!autoFocusCreate || autoFocusedRef.current) return;
    autoFocusedRef.current = true;
    const timer = window.setTimeout(() => createInputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [autoFocusCreate]);

  async function toggleTask(task: TaskDTO) {
    setBusyTaskId(task.id);
    const result = await setTaskStatusAction({
      id: task.id,
      status: task.status === "DONE" ? "TODO" : "DONE",
    });
    setBusyTaskId(null);
    if (!result.ok) {
      toast.error("Couldn't update the task", { description: result.error });
      return;
    }
    refresh();
  }

  async function detachTask(task: TaskDTO) {
    setBusyTaskId(task.id);
    const result = await updateTaskAction({ id: task.id, goalId: null });
    setBusyTaskId(null);
    if (!result.ok) {
      toast.error("Couldn't remove the task from this goal", { description: result.error });
      return;
    }
    toast.success("Task removed from goal");
    refresh();
  }

  async function handleCreateTask(event: React.FormEvent) {
    event.preventDefault();
    const title = newTitle.trim();
    if (!title || creatingTask) return;

    setCreatingTask(true);
    const result = await createTaskAction({
      title,
      goalId,
      // A task written inside a goal starts in Today, like any other quick-add.
      scheduledDate: today,
    });
    setCreatingTask(false);
    if (!result.ok) {
      toast.error("Couldn't create the task", { description: result.error });
      return;
    }
    setNewTitle("");
    refresh();
    createInputRef.current?.focus();
  }

  async function attachTask(candidate: GoalCandidateDTO) {
    setBusyTaskId(candidate.id);
    const result = await updateTaskAction({ id: candidate.id, goalId });
    setBusyTaskId(null);
    if (!result.ok) {
      toast.error("Couldn't attach the task", { description: result.error });
      return;
    }
    toast.success("Task attached to goal");
    refresh();
  }

  async function saveWhy() {
    if (savingWhy) return;
    setSavingWhy(true);
    const result = await updateGoalAction({ id: goalId, description: why });
    setSavingWhy(false);
    if (!result.ok) {
      toast.error("Couldn't save the goal notes", { description: result.error });
      return;
    }
    toast.success("Why saved");
    refresh();
  }

  async function linkHabit(habitId: string) {
    if (!habitId) return;
    setLinkingHabit(true);
    const result = await updateHabitAction({ id: habitId, goalId });
    setLinkingHabit(false);
    if (!result.ok) {
      toast.error("Couldn't link the habit", { description: result.error });
      return;
    }
    refresh();
  }

  async function unlinkHabit(habit: HabitDTO) {
    setBusyHabitId(habit.id);
    const result = await updateHabitAction({ id: habit.id, goalId: null });
    setBusyHabitId(null);
    if (!result.ok) {
      toast.error("Couldn't unlink the habit", { description: result.error });
      return;
    }
    refresh();
  }

  async function toggleArchive() {
    setBusyAction(true);
    const result = await archiveGoalAction({
      id: goalId,
      archived: !detail.goal.archived,
    });
    setBusyAction(false);
    if (!result.ok) {
      toast.error("Couldn't update the goal", { description: result.error });
      return;
    }
    toast.success(detail.goal.archived ? "Goal restored" : "Goal archived");
    refresh();
  }

  async function markComplete() {
    setBusyAction(true);
    const result = await completeGoalAction({ id: goalId });
    setBusyAction(false);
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

  const goal = detail.goal;
  const status = goalStatus(goal);
  const openTasks = detail.tasks.filter((task) => task.status === "TODO");
  const completedTasks = detail.tasks.filter((task) => task.status === "DONE");
  const linkedHabits = detail.habits.filter((habit) => habit.goalId === goalId);
  const availableHabits = detail.habits.filter((habit) => habit.goalId !== goalId);
  const candidates = detail.candidates.filter((candidate) =>
    candidate.title.toLowerCase().includes(candidateQuery.trim().toLowerCase()),
  );
  const whyDirty = (goal.description ?? "") !== why.trim();

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6 sm:px-6 lg:py-10">
      {/* Top navigation: breadcrumb back to the goals list + header actions. */}
      <nav
        aria-label="Goal navigation"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <Link
            href="/goals"
            prefetch={false}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 font-medium transition-colors hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Goals
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="max-w-52 truncate text-foreground sm:max-w-sm">{goal.name}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2 text-xs"
            onClick={() => setEditing(true)}
          >
            <Pencil className="mr-1.5 h-3.5 w-3.5" />
            Edit
          </Button>
          {status !== "completed" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2 text-xs"
              disabled={busyAction || goal.openTaskCount === 0}
              onClick={() => void markComplete()}
            >
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
              Mark complete
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2 text-xs"
            disabled={busyAction}
            onClick={() => void toggleArchive()}
          >
            {goal.archived ? (
              <>
                <ArchiveRestore className="mr-1.5 h-3.5 w-3.5" />
                Unarchive
              </>
            ) : (
              <>
                <Archive className="mr-1.5 h-3.5 w-3.5" />
                Archive
              </>
            )}
          </Button>
        </div>
      </nav>

      <header className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg"
            style={{ backgroundColor: `${goal.color}22`, color: goal.color }}
          >
            <Target className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 truncate text-lg font-semibold tracking-tight">
                {goal.name}
              </h1>
              {status !== "active" ? (
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    status === "completed"
                      ? "bg-primary/15 text-primary"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {status === "completed" ? (
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  ) : null}
                  {STATUS_LABEL[status]}
                </span>
              ) : null}
            </div>
            {goal.description ? (
              <p className="mt-1 max-w-prose break-words text-sm text-muted-foreground">
                {goal.description}
              </p>
            ) : null}
          </div>
        </div>

        <GoalProgressBar goal={goal} />
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* Linked tasks */}
        <section
          aria-labelledby="goal-tasks-heading"
          className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="goal-tasks-heading"
              className="text-sm font-semibold tracking-tight"
            >
              Linked tasks
            </h2>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {openTasks.length} open · {completedTasks.length} done
            </span>
          </div>

          <form onSubmit={handleCreateTask} className="flex items-center gap-1.5">
            <Plus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <Input
              ref={createInputRef}
              value={newTitle}
              disabled={creatingTask}
              maxLength={200}
              placeholder="Create a task in this goal…"
              aria-label="New task title in this goal"
              className="h-8 text-sm"
              onChange={(event) => setNewTitle(event.target.value)}
            />
            {newTitle.trim() ? (
              <Button
                type="submit"
                size="sm"
                className="h-8 px-2 text-xs"
                disabled={creatingTask}
              >
                {creatingTask ? "Adding…" : "Add"}
              </Button>
            ) : null}
          </form>

          {openTasks.length > 0 ? (
            <TaskGroup
              label="Open"
              tasks={openTasks}
              busyTaskId={busyTaskId}
              categories={categories}
              onToggle={toggleTask}
              onDetach={detachTask}
            />
          ) : (
            <p className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
              No open tasks yet. Add one above, or attach an existing task.
            </p>
          )}

          {completedTasks.length > 0 ? (
            <TaskGroup
              label="Completed"
              tasks={completedTasks}
              busyTaskId={busyTaskId}
              categories={categories}
              onToggle={toggleTask}
              onDetach={detachTask}
            />
          ) : null}

          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 justify-start text-xs"
              onClick={() => setAttaching((value) => !value)}
              aria-expanded={attaching}
            >
              <Link2 className="mr-1.5 h-3.5 w-3.5" />
              {attaching ? "Close attach list" : "Attach existing task"}
            </Button>

            {attaching ? (
              <div className="flex flex-col gap-2 rounded-md border border-border p-2">
                <Input
                  value={candidateQuery}
                  placeholder="Search open tasks…"
                  aria-label="Search tasks to attach"
                  className="h-8 text-sm"
                  onChange={(event) => setCandidateQuery(event.target.value)}
                />
                {candidates.length === 0 ? (
                  <p className="px-1 py-2 text-xs text-muted-foreground">
                    {detail.candidates.length === 0
                      ? "Every open task already belongs to this goal."
                      : "No open task matches that search."}
                  </p>
                ) : (
                  <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                    {candidates.map((candidate) => {
                      const otherGoal = candidate.goalId
                        ? (goals.find((item) => item.id === candidate.goalId) ?? null)
                        : null;
                      const category =
                        categories.find((item) => item.id === candidate.categoryId) ?? null;
                      return (
                        <li
                          key={candidate.id}
                          className="flex items-center gap-2 rounded-sm px-1 py-1 text-sm hover:bg-accent/60"
                        >
                          {category ? (
                            <CategoryGlyph
                              icon={category.icon}
                              color={category.color}
                              className="h-3.5 w-3.5 shrink-0"
                            />
                          ) : null}
                          <span className="min-w-0 flex-1 truncate">{candidate.title}</span>
                          {otherGoal ? (
                            <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">
                              {otherGoal.name}
                            </span>
                          ) : null}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-xs"
                            disabled={busyTaskId === candidate.id}
                            onClick={() => void attachTask(candidate)}
                          >
                            Attach
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        </section>

        <div className="flex flex-col gap-4">
          {/* Why / motivation */}
          <section
            aria-labelledby="goal-why-heading"
            className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 shadow-sm"
          >
            <Label
              htmlFor="goal-why"
              id="goal-why-heading"
              className="text-sm font-semibold tracking-tight"
            >
              Notes / Why
            </Label>
            <Textarea
              id="goal-why"
              value={why}
              onChange={(event) => setWhy(event.target.value)}
              maxLength={GOAL_DESCRIPTION_MAX_LENGTH}
              rows={4}
              placeholder="Why does this goal matter? A line or two of motivation for future you."
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {why.trim().length}/{GOAL_DESCRIPTION_MAX_LENGTH}
              </span>
              {whyDirty ? (
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={savingWhy}
                  onClick={() => void saveWhy()}
                >
                  {savingWhy ? "Saving…" : "Save why"}
                </Button>
              ) : null}
            </div>
          </section>

          {/* Linked habits */}
          <section
            aria-labelledby="goal-habits-heading"
            className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="goal-habits-heading"
                className="text-sm font-semibold tracking-tight"
              >
                Linked habits
              </h2>
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {linkedHabits.length} linked
              </span>
            </div>

            {linkedHabits.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No habits linked yet. Link a recurring habit so daily work counts toward this
                goal.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {linkedHabits.map((habit) => (
                  <li
                    key={habit.id}
                    className="flex items-center gap-2 rounded-md border border-border/70 px-2 py-1.5"
                  >
                    <Repeat
                      className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{habit.title}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {describeHabitCadence(habit.days)}
                        {habit.paused ? " · paused" : ""}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 shrink-0 text-muted-foreground"
                      aria-label={`Unlink habit ${habit.title}`}
                      disabled={busyHabitId === habit.id}
                      onClick={() => void unlinkHabit(habit)}
                    >
                      <Unlink className="h-3.5 w-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            {availableHabits.length > 0 ? (
              <select
                aria-label="Link a habit to this goal"
                value=""
                disabled={linkingHabit}
                onChange={(event) => {
                  const next = event.target.value;
                  if (next) void linkHabit(next);
                }}
                className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">{linkingHabit ? "Linking…" : "Link a habit…"}</option>
                {availableHabits.map((habit) => (
                  <option key={habit.id} value={habit.id}>
                    {habit.title}
                    {habit.paused ? " (paused)" : ""}
                  </option>
                ))}
              </select>
            ) : detail.habits.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No habits yet. Create one on the Habits page and link it here.
              </p>
            ) : null}
          </section>
        </div>
      </div>

      <GoalDialog
        open={editing}
        onOpenChange={setEditing}
        goal={goal}
        onSaved={() => void reload({ resetWhy: true })}
      />
    </div>
  );
}

function TaskGroup({
  label,
  tasks,
  busyTaskId,
  categories,
  onToggle,
  onDetach,
}: {
  label: string;
  tasks: TaskDTO[];
  busyTaskId: string | null;
  categories: readonly CategoryDTO[];
  onToggle: (task: TaskDTO) => void;
  onDetach: (task: TaskDTO) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label} ({tasks.length})
      </h3>
      <ul className="flex flex-col">
        {tasks.map((task) => {
          const done = task.status === "DONE";
          const category = categories.find((item) => item.id === task.categoryId) ?? null;
          return (
            <li
              key={task.id}
              className="group/task flex items-center gap-2 rounded-md px-1 py-1.5 hover:bg-muted/60"
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={done}
                aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
                disabled={busyTaskId === task.id}
                onClick={() => onToggle(task)}
                className={cn(
                  "grid h-4 w-4 shrink-0 place-items-center rounded-sm border transition-colors",
                  done
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-muted-foreground/40 hover:border-primary",
                  busyTaskId === task.id && "opacity-60",
                )}
              >
                {done ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
              </button>
              {category ? (
                <CategoryGlyph
                  icon={category.icon}
                  color={category.color}
                  className="h-3.5 w-3.5 shrink-0"
                />
              ) : null}
              <span
                className={cn(
                  "min-w-0 flex-1 truncate text-sm",
                  done && "text-muted-foreground line-through",
                )}
              >
                {task.title}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 shrink-0 text-muted-foreground opacity-0 focus-visible:opacity-100 group-hover/task:opacity-100"
                aria-label={`Remove ${task.title} from this goal`}
                disabled={busyTaskId === task.id}
                onClick={() => onDetach(task)}
              >
                <Unlink className="h-3.5 w-3.5" />
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
