import "server-only";

import {
  categoryKey,
  UNCATEGORIZED_COLOR,
  UNCATEGORIZED_ID,
} from "@/lib/categories";
import { UNCATEGORIZED_LABEL } from "@/lib/constants";
import { buildHabitCompletionLog } from "@/lib/habits";
import {
  buildActivityOverlap,
  buildActivitySeries,
  buildMomentum,
  buildScopeCounts,
  buildWeekdayActivity,
  buildWorkloadCounts,
  bucketActivityByWeek,
  combineActivitySeries,
  type ActivityOverlap,
  type ActivityPoint,
  type ActivityRange,
  type CorrelationPoint,
  type HabitsSummary,
  type MomentumSummary,
  type ScopeCounts,
  type WeekdayActivity,
  type WorkloadAttentionTask,
  type WorkloadSummary,
} from "@/lib/stats";
import {
  addDays,
  dateOnlyInTimeZone,
  dateOnlyToDate,
  dateRange,
  diffInDays,
  startOfWeek,
} from "@/lib/dates";
import { isTaskOverdue, selectScopedTasks, type ViewScope } from "@/lib/views";
import type { RequestContext } from "@/server/context";
import { listEventsSince } from "@/server/services/events";
import { listGoals } from "@/server/services/goals";
import { listHabits } from "@/server/services/habits";
import { listTasks } from "@/server/services/tasks";
import { listCategories } from "@/server/services/taxonomy";
import type { GoalDTO, TaskDTO } from "@/types/kairos";

export type CategoryBreakdown = {
  /** A real category id, or `UNCATEGORIZED_ID` for tasks with no category. */
  id: string;
  name: string;
  color: string;
  total: number;
  completed: number;
  remaining: number;
  percentage: number;
};

export type StatisticsPayload = {
  scope: ViewScope;
  /** The resolved window this payload describes. */
  range: ActivityRange;
  /** Number of days in `range` (kept for the compact progress panel). */
  windowDays: number;
  today: string;
  /** Current state of the parent tasks in scope. */
  parents: ScopeCounts;
  /** Current state of their subtasks (counted separately, never merged). */
  subtasks: ScopeCounts;
  /** Historical completion/reopen activity, newest last. Weekly when long. */
  activity: ActivityPoint[];
  /**
   * Completions since the configured week start, always from the daily series so
   * a weekly-bucketed chart cannot make this figure wrong.
   */
  completedThisWeek: number;
  categoryBreakdown: CategoryBreakdown[];
  /** Completion activity per category over the selected window. */
  activityTotals: { completed: number; reopened: number };
  /** Current window compared with the window just before it. */
  momentum: MomentumSummary;
  /** Completions per weekday in the current window, ordered by week start. */
  weekdays: WeekdayActivity[];
  /** Overdue/due-soon workload and the tasks that need attention. */
  workload: WorkloadSummary;
  /** Goals with their current progress, for the goals overview card. */
  goals: GoalDTO[];
  /** Habits and their check-ins inside the selected window. */
  habits: HabitsSummary;
  /** Task completions and habit check-ins on the same timeline. */
  correlation: CorrelationPoint[];
  /** How often tasks and habits were done on the same day. */
  habitOverlap: ActivityOverlap;
  /** Completion rates for tasks linked to a goal vs tasks without one. */
  goalLinkStats: GoalLinkComparison;
};

export type GoalLinkComparison = {
  withGoal: ScopeCounts;
  withoutGoal: ScopeCounts;
};

const UNCATEGORIZED = {
  id: UNCATEGORIZED_ID,
  name: UNCATEGORIZED_LABEL,
  color: UNCATEGORIZED_COLOR,
};

/**
 * Statistics for one scope.
 *
 * "Current" numbers come from the task table; "historical" numbers come from
 * immutable `TaskEvent` rows, so a task that is reopened today still counts as
 * completed on the day it was actually finished.
 */
export async function getStatistics(
  ctx: RequestContext,
  options: {
    scope: ViewScope;
    range: ActivityRange;
    /**
     * Tasks already loaded for this request. The workspace reads them anyway, so
     * passing them in avoids a second identical table scan.
     */
    tasks?: readonly TaskDTO[];
  },
): Promise<StatisticsPayload> {
  const { userId, today, timeZone } = ctx;
  const { scope, range } = options;

  const [tasks, categories, goals, habitList] = await Promise.all([
    options.tasks ? Promise.resolve(options.tasks) : listTasks(userId),
    listCategories(userId),
    listGoals(userId),
    listHabits(ctx),
  ]);

  const scoped = selectScopedTasks(scope, tasks, today);
  const subtasks = scoped.flatMap((task) =>
    task.subtasks.map((subtask) => ({ status: subtask.status })),
  );

  // The previous window has the same length and sits immediately before this
  // one, so the two completion totals are directly comparable.
  const previousFrom = addDays(range.from, -range.windowDays);
  const previousDays = dateRange(previousFrom, addDays(range.from, -1));

  // Fetch a little more than both windows so timezone offsets cannot clip a day.
  const since = dateOnlyToDate(addDays(previousFrom, -2));
  // Only completion history is charted; reading every event type would grow
  // without bound as the workspace is used, and is discarded immediately.
  const events = await listEventsSince(userId, since, ["completed", "reopened"]);
  const dailyActivity = buildActivitySeries(events, range.days, timeZone);
  const previousActivity = buildActivitySeries(events, previousDays, timeZone);
  const activity = range.weekly ? bucketActivityByWeek(dailyActivity) : dailyActivity;
  const weekStart = startOfWeek(today, ctx.settings.weekStartsOn);

  const categoryBreakdown = buildCategoryBreakdown(tasks, categories);
  const workload = buildWorkload(scoped, today, timeZone);
  const habitLog = buildHabitCompletionLog(events);
  const habits = buildHabitsSummary(habitList, habitLog, new Set(range.days));

  const trackedHabits = habitList.filter((habit) => !habit.paused);
  const habitDailyActivity: ActivityPoint[] = range.days.map((date) => ({
    date,
    completed: trackedHabits.filter((habit) => habitLog.get(habit.id)?.has(date)).length,
    reopened: 0,
  }));
  const habitActivity = range.weekly
    ? bucketActivityByWeek(habitDailyActivity)
    : habitDailyActivity;

  const goalLinkStats: GoalLinkComparison = {
    withGoal: buildScopeCounts(scoped.filter((task) => task.goalId !== null)),
    withoutGoal: buildScopeCounts(scoped.filter((task) => task.goalId === null)),
  };

  return {
    scope,
    range,
    windowDays: range.windowDays,
    today,
    parents: buildScopeCounts(scoped),
    subtasks: buildScopeCounts(subtasks),
    activity,
    completedThisWeek: dailyActivity
      .filter((point) => point.date >= weekStart)
      .reduce((total, point) => total + point.completed, 0),
    categoryBreakdown,
    activityTotals: {
      completed: dailyActivity.reduce((total, point) => total + point.completed, 0),
      reopened: dailyActivity.reduce((total, point) => total + point.reopened, 0),
    },
    momentum: buildMomentum(dailyActivity, previousActivity),
    weekdays: buildWeekdayActivity(dailyActivity, ctx.settings.weekStartsOn),
    workload,
    goals,
    habits,
    correlation: combineActivitySeries(activity, habitActivity),
    habitOverlap: buildActivityOverlap(
      combineActivitySeries(dailyActivity, habitDailyActivity),
    ),
    goalLinkStats,
  };
}

/** Age in days from a free timestamp to a date-only "today" in the user's timezone. */
function ageInDays(isoTimestamp: string, today: string, timeZone: string): number {
  const instant = new Date(isoTimestamp);
  if (Number.isNaN(instant.getTime())) return 0;
  return Math.max(0, diffInDays(today, dateOnlyInTimeZone(instant, timeZone)));
}

function buildWorkload(
  tasks: readonly TaskDTO[],
  today: string,
  timeZone: string,
): WorkloadSummary {
  const open = tasks.filter((task) => task.status === "TODO");
  const counts = buildWorkloadCounts(tasks, today);

  const overdue = open
    .filter((task) => isTaskOverdue(task, today))
    .sort((a, b) => {
      const aDate = a.dueDate ?? a.scheduledDate ?? "";
      const bDate = b.dueDate ?? b.scheduledDate ?? "";
      return aDate.localeCompare(bDate) || a.createdAt.localeCompare(b.createdAt);
    })
    .slice(0, 5)
    .map((task) => toAttentionTask(task, today, timeZone));

  const oldestOpen = [...open]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, 5)
    .map((task) => toAttentionTask(task, today, timeZone));

  return { counts, overdue, oldestOpen };
}

function toAttentionTask(
  task: TaskDTO,
  today: string,
  timeZone: string,
): WorkloadAttentionTask {
  return {
    id: task.id,
    title: task.title,
    categoryId: task.categoryId,
    goalId: task.goalId,
    date: task.dueDate ?? task.scheduledDate ?? null,
    ageDays: ageInDays(task.createdAt, today, timeZone),
  };
}

function buildHabitsSummary(
  habits: readonly {
    id: string;
    title: string;
    paused: boolean;
    goalId: string | null;
  }[],
  log: ReturnType<typeof buildHabitCompletionLog>,
  rangeDays: ReadonlySet<string>,
): HabitsSummary {
  const items = habits
    .map((habit) => {
      const days = log.get(habit.id);
      let checkIns = 0;
      if (days) {
        for (const day of days) if (rangeDays.has(day)) checkIns += 1;
      }
      return {
        id: habit.id,
        title: habit.title,
        paused: habit.paused,
        goalId: habit.goalId,
        checkIns,
      };
    })
    .sort((a, b) => b.checkIns - a.checkIns || a.title.localeCompare(b.title));

  const linkedCheckIns = items
    .filter((item) => item.goalId !== null)
    .reduce((sum, item) => sum + item.checkIns, 0);
  const checkIns = items.reduce((sum, item) => sum + item.checkIns, 0);

  return {
    total: habits.length,
    tracked: habits.filter((habit) => !habit.paused).length,
    linked: habits.filter((habit) => habit.goalId !== null).length,
    checkIns,
    linkedCheckIns,
    unlinkedCheckIns: checkIns - linkedCheckIns,
    items,
  };
}

function buildCategoryBreakdown(
  tasks: readonly TaskDTO[],
  categories: readonly { id: string; name: string; color: string }[],
): CategoryBreakdown[] {
  const rows = new Map<string, CategoryBreakdown>();

  for (const category of categories) {
    rows.set(category.id, {
      id: category.id,
      name: category.name,
      color: category.color,
      total: 0,
      completed: 0,
      remaining: 0,
      percentage: 0,
    });
  }

  for (const task of tasks) {
    // The same key the filter and the sidebar counters use, so "no category"
    // means one thing across the whole app.
    const key = categoryKey(task.categoryId);
    let row = rows.get(key);
    if (!row) {
      row = { ...UNCATEGORIZED, total: 0, completed: 0, remaining: 0, percentage: 0 };
      rows.set(key, row);
    }
    row.total += 1;
    if (task.status === "DONE") row.completed += 1;
    else row.remaining += 1;
  }

  return [...rows.values()]
    .filter((row) => row.total > 0)
    .map((row) => ({
      ...row,
      percentage: row.total === 0 ? 0 : Math.round((row.completed / row.total) * 100),
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
