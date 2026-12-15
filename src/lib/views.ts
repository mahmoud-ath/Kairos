/**
 * View grouping rules.
 *
 * These functions are pure and generic over any task-like shape, so the same
 * rules drive the task list (full DTOs), the sidebar counters and the
 * right-hand progress panel (lightweight summaries). A task is only ever placed
 * in one section per view.
 */

import { categoryKey } from "@/lib/categories";
import { addDays, compareDateOnly, formatRelativeDate } from "@/lib/dates";
import type { TaskStatus } from "@/types/kairos";

export type TaskLike = {
  id: string;
  status: TaskStatus;
  categoryId: string | null;
  scheduledDate: string | null;
  dueDate: string | null;
  position: number;
  /** Pinned open tasks lead every view they belong to. */
  pinned?: boolean;
  completedAt?: string | null;
  /** Set on a generated habit instance (see `isHabitTask`). */
  habitId?: string | null;
};

export type SectionKind =
  | "pinned"
  | "past"
  | "today"
  | "upcoming"
  | "unscheduled"
  | "completed"
  | "all";

export type TaskSection<T extends TaskLike = TaskLike> = {
  /** Stable key for React and for drag-and-drop droppables. */
  key: string;
  title: string;
  kind: SectionKind;
  /** The date this group represents, otherwise `null`. */
  date: string | null;
  tasks: T[];
  /**
   * How many tasks the group held before it was shortened for display.
   * `undefined` means `tasks` is the whole group. The Completed view pages
   * through it; All Tasks only previews its most recent entries.
   */
  total?: number;
};

export type ViewScope =
  | { kind: "today" }
  | { kind: "all" }
  | { kind: "completed" }
  | { kind: "category"; categoryId: string };

export type GroupOptions<T extends TaskLike> = {
  scope: ViewScope;
  tasks: readonly T[];
  today: string;
  /** Whether completed tasks are part of the current filter selection. */
  includeCompleted: boolean;
  /**
   * Whether All Tasks shortens its Completed group to the latest
   * `COMPLETED_PREVIEW_LIMIT` entries. On by default, because that is what the
   * page shows; counters and statistics turn it off so they still see the whole
   * history (see `selectScopedTasks`).
   */
  previewCompleted?: boolean;
};

/**
 * How many completed tasks All Tasks *previews* at the end of its list.
 *
 * All Tasks is a plan of what is left to do, so the finished work is a footnote
 * there: the ten most recent completions, with the true total shown next to
 * them. The full, pageable history lives in the Completed view — nothing is
 * hidden, it just moved to the page that is about it.
 */
export const COMPLETED_PREVIEW_LIMIT = 10;

/** How many completed tasks one page of the Completed view holds. */
export const COMPLETED_PAGE_SIZE = 20;

/**
 * A task is overdue when it is unfinished and either its deadline or its
 * planned day has already passed.
 *
 * ("due date has passed, or scheduled date has passed, and it remains
 * unfinished" → unfinished AND (due passed OR scheduled passed).)
 */
export function isTaskOverdue(task: TaskLike, today: string): boolean {
  if (task.status === "DONE") return false;
  const scheduledPassed =
    task.scheduledDate !== null && compareDateOnly(task.scheduledDate, today) < 0;
  const duePassed = task.dueDate !== null && compareDateOnly(task.dueDate, today) < 0;
  return scheduledPassed || duePassed;
}

export function isDone(task: TaskLike): boolean {
  return task.status === "DONE";
}

/**
 * True when the task is one day's generated instance of a habit.
 *
 * Habit instances are deliberately quarantined: they appear in **Today** and on
 * the habits page, and never in All Tasks, Completed, a category view or in any
 * counter derived from those. The habit itself is configured on the habits page,
 * so there is nothing to edit here either.
 */
export function isHabitTask(task: TaskLike): boolean {
  return Boolean(task.habitId);
}

/** The day a task is anchored to for grouping: planned day first, then deadline. */
export function taskAnchorDate(task: TaskLike): string | null {
  return task.scheduledDate ?? task.dueDate ?? null;
}

/**
 * Anchor used by date-grouped views (All Tasks).
 *
 * Overdue work is grouped under the day that makes it late (its deadline, or
 * its planned day when there is no deadline) so nothing hides in the future.
 */
export function groupedAnchorDate(task: TaskLike, today: string): string | null {
  if (isTaskOverdue(task, today)) {
    return task.dueDate ?? task.scheduledDate ?? null;
  }
  return taskAnchorDate(task);
}

function sortTasks<T extends TaskLike>(tasks: readonly T[]): T[] {
  return [...tasks].sort((a, b) => {
    if (a.position !== b.position) return a.position - b.position;
    return a.id < b.id ? -1 : 1;
  });
}

function plainSection<T extends TaskLike>(
  key: string,
  title: string,
  kind: SectionKind,
  tasks: readonly T[],
  date: string | null = null,
): TaskSection<T> {
  return { key, title, kind, date, tasks: sortTasks(tasks) };
}

function dateSection<T extends TaskLike>(
  date: string,
  today: string,
  tasks: readonly T[],
): TaskSection<T> {
  const comparison = compareDateOnly(date, today);
  return plainSection(
    `date:${date}`,
    formatRelativeDate(date, today),
    comparison === 0 ? "today" : comparison < 0 ? "past" : "upcoming",
    tasks,
    date,
  );
}

/** Completed tasks are ordered by completion time, newest first. */
function completedSection<T extends TaskLike>(
  tasks: readonly T[],
  limit?: number,
): TaskSection<T> {
  const sorted = [...tasks].sort((a, b) => {
    const aTime = a.completedAt ? Date.parse(a.completedAt) : 0;
    const bTime = b.completedAt ? Date.parse(b.completedAt) : 0;
    if (aTime !== bTime) return bTime - aTime;
    return a.id < b.id ? -1 : 1;
  });
  const shown = limit === undefined ? sorted : sorted.slice(0, limit);
  return {
    key: "completed",
    title: "Completed",
    kind: "completed",
    date: null,
    tasks: shown,
    total: shown.length === sorted.length ? undefined : sorted.length,
  };
}

/** Group tasks by the day they belong to (past days included). */
function groupByDay<T extends TaskLike>(
  tasks: readonly T[],
  today: string,
): { dates: string[]; byDate: Map<string, T[]>; unscheduled: T[] } {
  const byDate = new Map<string, T[]>();
  const unscheduled: T[] = [];

  for (const task of tasks) {
    const anchor = groupedAnchorDate(task, today);
    if (!anchor) {
      unscheduled.push(task);
      continue;
    }
    const bucket = byDate.get(anchor) ?? [];
    bucket.push(task);
    byDate.set(anchor, bucket);
  }

  return { dates: [...byDate.keys()].sort(compareDateOnly), byDate, unscheduled };
}

/**
 * Date-grouped sections, latest day first.
 *
 * Shared by All Tasks and a category view so both read the same way: the
 * furthest planned day leads, then today, then the days already behind us — a
 * late task sits under the day that makes it late instead of being collected
 * into a single "Overdue" pile — followed by unscheduled and completed work.
 */
function dateGroupedSections<T extends TaskLike>(
  visible: readonly T[],
  done: readonly T[],
  today: string,
  previewCompleted: boolean,
): TaskSection<T>[] {
  const { dates, byDate, unscheduled } = groupByDay(visible, today);
  const sections: TaskSection<T>[] = [...dates]
    .sort((a, b) => compareDateOnly(b, a))
    .map((date) => dateSection(date, today, byDate.get(date) ?? []));
  if (unscheduled.length > 0) {
    sections.push(plainSection("unscheduled", "Unscheduled", "unscheduled", unscheduled));
  }
  if (done.length > 0) {
    sections.push(
      completedSection(done, previewCompleted ? COMPLETED_PREVIEW_LIMIT : undefined),
    );
  }
  return sections;
}

/** The leading group for pinned open work. */
function pinnedSection<T extends TaskLike>(tasks: readonly T[]): TaskSection<T> {
  return plainSection("pinned", "Pinned", "pinned", tasks);
}

/**
 * Split open tasks into pinned lead items and everything else.
 *
 * Pinned tasks are not copied into their date group as well: each task stays in
 * exactly one section, so views never list (or count) the same task twice.
 */
function splitPinned<T extends TaskLike>(
  tasks: readonly T[],
): { pinned: T[]; rest: T[] } {
  const pinned: T[] = [];
  const rest: T[] = [];
  for (const task of tasks) {
    if (task.pinned) pinned.push(task);
    else rest.push(task);
  }
  return { pinned, rest };
}

/** Which completed tasks still belong to a given view. */
function matchesDoneScope(scope: ViewScope, task: TaskLike, today: string): boolean {
  switch (scope.kind) {
    case "today": {
      const anchor = taskAnchorDate(task);
      return anchor !== null && compareDateOnly(anchor, today) === 0;
    }
    case "category":
      return task.categoryId === scope.categoryId;
    default:
      return true;
  }
}

/**
 * Build the sections rendered by the task workspace.
 *
 * `tasks` should already contain every task in scope; search and filter controls
 * narrow the list before this runs (see `applyFilters`).
 */
export function buildSections<T extends TaskLike>({
  scope,
  tasks,
  today,
  includeCompleted,
  previewCompleted = true,
}: GroupOptions<T>): TaskSection<T>[] {
  // Habit instances are in scope for Today only, whatever list is handed in.
  const inScope: readonly T[] =
    scope.kind === "today" ? tasks : tasks.filter((task) => !isHabitTask(task));

  if (scope.kind === "completed") {
    const done = inScope.filter(isDone);
    return done.length > 0 ? [completedSection(done)] : [];
  }

  // Open tasks are grouped by date; completed tasks only ever appear in the
  // dedicated Completed section, so a task is never listed twice.
  const visible = inScope.filter((task) => !isDone(task));
  const done = includeCompleted
    ? inScope.filter((task) => isDone(task) && matchesDoneScope(scope, task, today))
    : [];

  switch (scope.kind) {
    case "today": {
      // One group only: what is planned for (or due) today.
      //
      // Overdue work is deliberately NOT listed here. Today is a plan for the
      // day, not a backlog: late tasks are surfaced in All Tasks, grouped under
      // the day that makes them late, and counted in the progress panel. A task
      // is still never listed twice.
      const dueToday = visible.filter((task) => {
        const anchor = taskAnchorDate(task);
        return anchor !== null && compareDateOnly(anchor, today) === 0;
      });
      // A pinned task that belongs to today leads today's list; pinning never
      // pulls a task into a view it is not already part of.
      const { pinned, rest } = splitPinned(dueToday);
      const sections: TaskSection<T>[] = [];
      if (pinned.length > 0) sections.push(pinnedSection(pinned));
      sections.push(plainSection("today", "Today", "today", rest, today));
      if (done.length > 0) sections.push(completedSection(done));
      return sections;
    }

    case "all": {
      // Every day that has work, latest first. Unscheduled and completed work
      // close the list, because neither belongs to a day. Pinned open tasks
      // lead the list instead of sitting inside a day group.
      const { pinned, rest } = splitPinned(visible);
      const sections: TaskSection<T>[] = [];
      if (pinned.length > 0) sections.push(pinnedSection(pinned));
      sections.push(...dateGroupedSections(rest, done, today, previewCompleted));
      return sections;
    }

    case "category": {
      // A category reads exactly like All Tasks, only filtered: same day groups,
      // same order, so "yesterday" and earlier days are groups rather than one
      // merged Overdue pile. Its Completed group is the whole history, paged by
      // the workspace, so a category never hides finished work.
      const scoped = visible.filter((task) => task.categoryId === scope.categoryId);
      const { pinned, rest } = splitPinned(scoped);
      const sections: TaskSection<T>[] = [];
      if (pinned.length > 0) sections.push(pinnedSection(pinned));
      sections.push(...dateGroupedSections(rest, done, today, false));
      return sections;
    }
  }
}

/** Every task that belongs to `scope`, using the same rules as the task list. */
export function selectScopedTasks<T extends TaskLike>(
  scope: ViewScope,
  tasks: readonly T[],
  today: string,
): T[] {
  // No preview limit: callers count and measure what is in scope, and a
  // truncated list would silently under-report the history.
  return buildSections({
    scope,
    tasks,
    today,
    includeCompleted: true,
    previewCompleted: false,
  }).flatMap((section) => section.tasks);
}

export type ViewCounts = {
  today: number;
  overdue: number;
  all: number;
  completed: number;
  open: number;
  unscheduled: number;
  /** Habit instances still open today (the Habits badge in the sidebar). */
  habits: number;
  /**
   * Unfinished top-level tasks per category **key** — real ids plus
   * `UNCATEGORIZED_ID`, so tasks with no category are counted rather than
   * vanishing from every total that is broken down by category.
   */
  byCategory: Record<string, number>;
};

/**
 * Counters for the sidebar and the progress panel, derived from the same
 * grouping rules the task list uses so the numbers always agree.
 */
export function buildViewCounts(tasks: readonly TaskLike[], today: string): ViewCounts {
  const open = tasks.filter((task) => task.status === "TODO");
  const done = tasks.filter(isDone);

  // Habit instances are quarantined to Today, so every counter that describes
  // the ordinary task list (and the progress panel) skips them. The Today badge
  // and the Habits badge are the two that do look at them.
  const openRegular = open.filter((task) => !isHabitTask(task));
  const doneRegular = done.filter((task) => !isHabitTask(task));

  // Sidebar counters show unfinished work, so they are derived from the same
  // grouping rules the task list uses — with completed tasks left out.
  const countOpen = (scope: ViewScope) =>
    buildSections({ scope, tasks: open, today, includeCompleted: false }).reduce(
      (total, section) => total + section.tasks.length,
      0,
    );

  const byCategory: Record<string, number> = {};
  for (const task of openRegular) {
    const key = categoryKey(task.categoryId);
    byCategory[key] = (byCategory[key] ?? 0) + 1;
  }

  const unscheduled = openRegular.filter(
    (task) => groupedAnchorDate(task, today) === null,
  ).length;

  return {
    today: countOpen({ kind: "today" }),
    overdue: openRegular.filter((task) => isTaskOverdue(task, today)).length,
    all: openRegular.length,
    completed: doneRegular.length,
    open: openRegular.length,
    unscheduled,
    habits: open.filter(
      (task) => isHabitTask(task) && taskAnchorDate(task) === today,
    ).length,
    byCategory,
  };
}

/**
 * Default planned date applied by quick-add.
 *
 * Every new task is attached to the day it is created in, so nothing piles up
 * in an undated list. The field stays editable before and after creating it.
 */
export function defaultScheduledDate(_scope: ViewScope, today: string): string | null {
  return today;
}

/** Default category applied by quick-add for a given view. */
export function defaultCategoryId(scope: ViewScope): string | null {
  return scope.kind === "category" ? scope.categoryId : null;
}

/** Tomorrow's date, used by the "reschedule" shortcuts. */
export function tomorrow(today: string): string {
  return addDays(today, 1);
}
