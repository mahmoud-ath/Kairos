/**
 * Statistics helpers (pure).
 *
 * Kairos keeps two distinct ideas apart:
 *  - *current* state: how many parent tasks are done vs. remaining right now
 *    (derived from the task table)
 *  - *historical* activity: how much work was completed on each day, derived
 *    from immutable `TaskEvent` rows so it survives reopens and edits.
 */

import {
  addDays,
  compareDateOnly,
  dateOnlyInTimeZone,
  dateOnlyToDate,
  dateRange,
  diffInDays,
  formatMonthDay,
  formatMonthDayYear,
  isValidDateOnly,
  lastNDays,
} from "@/lib/dates";
import { isHabitEventMetadata, parseTaskEventMetadata } from "@/lib/events";

export type TaskEventLike = {
  id?: string;
  taskId: string | null;
  action: string;
  timestamp: string | Date;
  metadata?: string | null;
};

export type ActivityPoint = {
  /** `YYYY-MM-DD` in the user's timezone. */
  date: string;
  completed: number;
  reopened: number;
};

export type ScopeCounts = {
  total: number;
  completed: number;
  remaining: number;
  /** Completion percentage for the scope, 0–100. */
  percentage: number;
};

export function completionPercentage(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((completed / total) * 100);
}

/** Current-state counts for a set of tasks (parents or subtasks). */
export function buildScopeCounts(items: readonly { status: string }[]): ScopeCounts {
  const completed = items.filter((item) => item.status === "DONE").length;
  return {
    total: items.length,
    completed,
    remaining: items.length - completed,
    percentage: completionPercentage(completed, items.length),
  };
}

/**
 * A stable identity for the task an event belongs to.
 *
 * `TaskEvent.taskId` becomes null when the task is deleted, so the id is also
 * stored inside `metadata`. Events are compared per task per day, which is what
 * keeps repeated checkbox clicks from inflating a day's completion count.
 */
export function eventTaskKey(event: TaskEventLike): string | null {
  if (event.taskId) return event.taskId;
  if (event.metadata) {
    const taskId = parseTaskEventMetadata(event.metadata).taskId;
    if (taskId) return taskId;
  }
  return event.id ?? null;
}

/**
 * True when the event was written for a habit's generated task.
 *
 * Habit instances are quarantined out of every task view, so their completions
 * are left out of the task statistics too — otherwise `activity` would count
 * work that `parents` deliberately excludes, and the same page would disagree
 * with itself. Habits have their own page.
 */
export function isHabitEvent(event: TaskEventLike): boolean {
  if (!event.metadata) return false;
  return isHabitEventMetadata(parseTaskEventMetadata(event.metadata));
}

/**
 * Bucket events into a day-by-day series.
 *
 * Each task counts at most once per day per action, so toggling a checkbox
 * back and forth cannot inflate the same task's daily completion count.
 */
export function buildActivitySeries(
  events: readonly TaskEventLike[],
  days: readonly string[],
  timeZone: string,
): ActivityPoint[] {
  const completedByDay = new Map<string, Set<string>>();
  const reopenedByDay = new Map<string, Set<string>>();
  const known = new Set(days);

  for (const event of events) {
    if (event.action !== "completed" && event.action !== "reopened") continue;
    if (isHabitEvent(event)) continue;
    const key = eventTaskKey(event);
    if (!key) continue;
    const instant =
      typeof event.timestamp === "string" ? new Date(event.timestamp) : event.timestamp;
    if (Number.isNaN(instant.getTime())) continue;
    const day = dateOnlyInTimeZone(instant, timeZone);
    if (!known.has(day)) continue;
    const bucket = event.action === "completed" ? completedByDay : reopenedByDay;
    const set = bucket.get(day) ?? new Set<string>();
    set.add(key);
    bucket.set(day, set);
  }

  return days.map((date) => ({
    date,
    completed: completedByDay.get(date)?.size ?? 0,
    reopened: reopenedByDay.get(date)?.size ?? 0,
  }));
}

export function activityTotals(series: readonly ActivityPoint[]) {
  return series.reduce(
    (totals, point) => ({
      completed: totals.completed + point.completed,
      reopened: totals.reopened + point.reopened,
    }),
    { completed: 0, reopened: 0 },
  );
}

/** Window of days used by the statistics page and the sidebar trend chart. */
export function activityWindow(days: number, today: string): string[] {
  return lastNDays(today, days);
}

/** The one-click windows offered by the statistics page. */
export const ACTIVITY_PRESETS = [7, 30, 90] as const;
export type ActivityPreset = (typeof ACTIVITY_PRESETS)[number];
export const DEFAULT_ACTIVITY_PRESET: ActivityPreset = 7;

/**
 * Hard ceiling for a custom range.
 *
 * A year of days is 366 buckets, which the chart can still render; anything
 * longer is clamped rather than rejected, so a hand-edited URL cannot ask for a
 * decade of bars.
 */
export const ACTIVITY_RANGE_MAX_DAYS = 366;

/** At or above this many days the activity chart buckets per week. */
export const ACTIVITY_WEEKLY_THRESHOLD_DAYS = 90;

/** A resolved statistics window: inclusive dates plus what to render. */
export type ActivityRange = {
  from: string;
  to: string;
  /** Every day in the window, oldest first. */
  days: string[];
  /** Number of days covered, inclusive. */
  windowDays: number;
  /** The preset this range came from, or `null` for a custom range. */
  preset: ActivityPreset | null;
  /** Human label: "30 days" or "Sep 1 – Nov 22". */
  label: string;
  /** True when `days` should be aggregated per week for display. */
  weekly: boolean;
};

export function isValidActivityPreset(value: number): value is ActivityPreset {
  return (ACTIVITY_PRESETS as readonly number[]).includes(value);
}

function buildActivityRange(
  from: string,
  to: string,
  preset: ActivityPreset | null,
): ActivityRange {
  const days = dateRange(from, to);
  const crossesYear = from.slice(0, 4) !== to.slice(0, 4);
  return {
    from,
    to,
    days,
    windowDays: days.length,
    preset,
    label:
      from === to
        ? formatMonthDay(from)
        : crossesYear
          ? `${formatMonthDayYear(from)} – ${formatMonthDayYear(to)}`
          : `${formatMonthDay(from)} – ${formatMonthDay(to)}`,
    weekly: days.length > ACTIVITY_WEEKLY_THRESHOLD_DAYS,
  };
}

/** A range ending today and covering the last `days` days. */
export function activityRangeForDays(today: string, days: number): ActivityRange {
  const preset = isValidActivityPreset(days) ? days : null;
  const count = Math.min(Math.max(Math.round(days) || 1, 1), ACTIVITY_RANGE_MAX_DAYS);
  return buildActivityRange(addDays(today, -(count - 1)), today, preset);
}

/**
 * Resolve the statistics window from the query string.
 *
 * `?from=&to=` wins when both are real dates (swapped if reversed, never later
 * than today, clamped to `ACTIVITY_RANGE_MAX_DAYS`); otherwise `?range=7|30|90`
 * is honoured, and anything else falls back to the 7-day default.
 */
export function resolveActivityRange(
  params: { range?: string | null; from?: string | null; to?: string | null },
  today: string,
): ActivityRange {
  if (isValidDateOnly(params.from) && isValidDateOnly(params.to)) {
    let from = params.from;
    let to = params.to;
    if (compareDateOnly(from, to) > 0) [from, to] = [to, from];
    // The future holds no history, so a range that reaches past today ends today.
    if (compareDateOnly(to, today) > 0) to = today;
    if (compareDateOnly(from, to) > 0) from = to;
    if (diffInDays(to, from) + 1 > ACTIVITY_RANGE_MAX_DAYS) {
      from = addDays(to, -(ACTIVITY_RANGE_MAX_DAYS - 1));
    }
    return buildActivityRange(from, to, null);
  }

  const requested = Number(params.range);
  return activityRangeForDays(
    today,
    isValidActivityPreset(requested) ? requested : DEFAULT_ACTIVITY_PRESET,
  );
}

/**
 * Sum a daily series into consecutive 7-day buckets, counted backwards from the
 * last day so the most recent bucket is always a full week.
 */
export function bucketActivityByWeek(points: readonly ActivityPoint[]): ActivityPoint[] {
  const buckets: ActivityPoint[] = [];
  let end = points.length;
  while (end > 0) {
    const start = Math.max(0, end - 7);
    const chunk = points.slice(start, end);
    buckets.unshift({
      date: chunk[0]!.date,
      completed: chunk.reduce((total, point) => total + point.completed, 0),
      reopened: chunk.reduce((total, point) => total + point.reopened, 0),
    });
    end = start;
  }
  return buckets;
}

/* -------------------------------------------------------------------------- */
/* Momentum, weekday patterns, workload and attention lists                   */
/* -------------------------------------------------------------------------- */

export type MomentumSummary = {
  completed: number;
  previousCompleted: number;
  delta: number;
  /** Percentage change vs the previous period; `null` when there was no prior activity. */
  changePercent: number | null;
  averagePerDay: number;
  bestDay: { date: string; completed: number } | null;
  /** Consecutive active days ending at the last day (today does not break it yet). */
  dayStreak: number;
};

/** Compare the selected window's daily activity with the window just before it. */
export function buildMomentum(
  current: readonly ActivityPoint[],
  previous: readonly ActivityPoint[],
): MomentumSummary {
  const completed = current.reduce((sum, point) => sum + point.completed, 0);
  const previousCompleted = previous.reduce((sum, point) => sum + point.completed, 0);
  const delta = completed - previousCompleted;

  let bestDay: { date: string; completed: number } | null = null;
  for (const point of current) {
    if (point.completed > 0 && (!bestDay || point.completed > bestDay.completed)) {
      bestDay = { date: point.date, completed: point.completed };
    }
  }

  // Walk back from the end; an empty last day (today still in progress) is
  // skipped so the streak is not reset before the day is over.
  let index = current.length - 1;
  if (index >= 0 && current[index].completed === 0) index -= 1;
  let dayStreak = 0;
  while (index >= 0 && current[index].completed > 0) {
    dayStreak += 1;
    index -= 1;
  }

  return {
    completed,
    previousCompleted,
    delta,
    changePercent:
      previousCompleted > 0 ? Math.round((delta / previousCompleted) * 100) : null,
    averagePerDay:
      current.length > 0 ? Math.round((completed / current.length) * 100) / 100 : 0,
    bestDay,
    dayStreak,
  };
}

export const WEEKDAY_LABELS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

export type WeekdayActivity = {
  weekday: number;
  label: string;
  completed: number;
};

/**
 * Completions per weekday across the daily series, ordered by the account's
 * week start (Monday first by default).
 */
export function buildWeekdayActivity(
  points: readonly ActivityPoint[],
  weekStartsOn = 1,
): WeekdayActivity[] {
  const totals = new Array<number>(7).fill(0);
  for (const point of points) {
    const weekday = dateOnlyToDate(point.date).getUTCDay();
    totals[weekday] += point.completed;
  }

  const order =
    weekStartsOn === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
  return order.map((weekday) => ({
    weekday,
    label: WEEKDAY_LABELS[weekday],
    completed: totals[weekday],
  }));
}

export type WorkloadTaskLike = {
  status: string;
  scheduledDate: string | null;
  dueDate: string | null;
  pinned?: boolean;
};

export type WorkloadCounts = {
  overdue: number;
  dueToday: number;
  dueNext7Days: number;
  unscheduled: number;
  pinned: number;
};

/**
 * Workload health for the open tasks in scope. Uses the same overdue rule as
 * the task views: unfinished AND (planned day passed OR deadline passed).
 */
export function buildWorkloadCounts(
  tasks: readonly WorkloadTaskLike[],
  today: string,
): WorkloadCounts {
  const nextWeek = addDays(today, 7);
  const counts: WorkloadCounts = {
    overdue: 0,
    dueToday: 0,
    dueNext7Days: 0,
    unscheduled: 0,
    pinned: 0,
  };

  for (const task of tasks) {
    if (task.status === "DONE") continue;
    if (task.pinned) counts.pinned += 1;

    const scheduledPassed =
      task.scheduledDate !== null && compareDateOnly(task.scheduledDate, today) < 0;
    const duePassed = task.dueDate !== null && compareDateOnly(task.dueDate, today) < 0;
    if (scheduledPassed || duePassed) counts.overdue += 1;

    if (task.dueDate) {
      const byDue = compareDateOnly(task.dueDate, today);
      if (byDue === 0) counts.dueToday += 1;
      else if (byDue > 0 && compareDateOnly(task.dueDate, nextWeek) <= 0) {
        counts.dueNext7Days += 1;
      }
    }

    if (!task.scheduledDate && !task.dueDate) counts.unscheduled += 1;
  }

  return counts;
}

export type WorkloadAttentionTask = {
  id: string;
  title: string;
  categoryId: string | null;
  goalId: string | null;
  date: string | null;
  /** How many days ago the task was created (0 = today). */
  ageDays: number;
};

export type WorkloadSummary = {
  counts: WorkloadCounts;
  overdue: WorkloadAttentionTask[];
  oldestOpen: WorkloadAttentionTask[];
};

export type HabitWindowStat = {
  id: string;
  title: string;
  paused: boolean;
  goalId: string | null;
  /** Completed days inside the selected statistics window. */
  checkIns: number;
};

export type HabitsSummary = {
  total: number;
  tracked: number;
  linked: number;
  checkIns: number;
  /** Check-ins from habits that are linked to a goal. */
  linkedCheckIns: number;
  /** Check-ins from habits with no goal. */
  unlinkedCheckIns: number;
  items: HabitWindowStat[];
};

/* -------------------------------------------------------------------------- */
/* Task / habit correlation                                                   */
/* -------------------------------------------------------------------------- */

export type CorrelationPoint = {
  date: string;
  tasks: number;
  habits: number;
};

export type ActivityOverlap = {
  /** Days with at least one completed task and one habit check-in. */
  both: number;
  tasksOnly: number;
  habitsOnly: number;
  neither: number;
};

/** Pair the task and habit activity series into one chart-friendly series. */
export function combineActivitySeries(
  tasks: readonly ActivityPoint[],
  habits: readonly ActivityPoint[],
): CorrelationPoint[] {
  const length = Math.min(tasks.length, habits.length);
  const points: CorrelationPoint[] = [];
  for (let index = 0; index < length; index += 1) {
    points.push({
      date: tasks[index]!.date,
      tasks: tasks[index]!.completed,
      habits: habits[index]!.completed,
    });
  }
  return points;
}

/** How often task completions and habit check-ins land on the same day. */
export function buildActivityOverlap(
  points: readonly CorrelationPoint[],
): ActivityOverlap {
  const overlap: ActivityOverlap = { both: 0, tasksOnly: 0, habitsOnly: 0, neither: 0 };
  for (const point of points) {
    const hasTasks = point.tasks > 0;
    const hasHabits = point.habits > 0;
    if (hasTasks && hasHabits) overlap.both += 1;
    else if (hasTasks) overlap.tasksOnly += 1;
    else if (hasHabits) overlap.habitsOnly += 1;
    else overlap.neither += 1;
  }
  return overlap;
}

/** The tabs the statistics page offers. */
export const STATISTICS_TABS = ["overview", "tasks", "habits", "goals"] as const;
export type StatisticsTab = (typeof STATISTICS_TABS)[number];

/** Resolve `?tab=` to a known tab, defaulting to the overview. */
export function resolveStatisticsTab(value: string | null | undefined): StatisticsTab {
  return (STATISTICS_TABS as readonly string[]).includes(value ?? "")
    ? (value as StatisticsTab)
    : "overview";
}

/**
 * The subset of statistics the task workspace and the progress panel need.
 * Kept in this pure module so client components can import the type safely.
 */
export type WorkspaceProgress = {
  parents: ScopeCounts;
  subtasks: ScopeCounts;
  activity: ActivityPoint[];
  windowDays: number;
};
