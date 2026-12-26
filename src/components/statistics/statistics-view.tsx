"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  CheckCircle2,
  CircleAlert,
  Minus,
  Repeat,
  Target,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  ActivityBarChart,
  CorrelationChart,
  DonutChart,
  DonutLegend,
  GoalProgressChart,
} from "@/components/statistics/charts";
import type { DonutSlice } from "@/components/statistics/donut-chart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { formatMonthDay, startOfWeek } from "@/lib/dates";
import {
  goalCompletedTaskCount,
  goalPath,
  goalProgressPercent,
  goalStatus,
  sortGoals,
  summarizeGoals,
} from "@/lib/goals";
import {
  ACTIVITY_PRESETS,
  ACTIVITY_RANGE_MAX_DAYS,
  type ActivityOverlap,
  type ActivityPoint,
  type ActivityRange,
  type CorrelationPoint,
  type HabitsSummary,
  type MomentumSummary,
  type ScopeCounts,
  type StatisticsTab,
  type WeekdayActivity,
  type WorkloadSummary,
} from "@/lib/stats";
import { cn } from "@/lib/utils";
import type { GoalDTO } from "@/types/kairos";

export type CategoryBreakdownRow = {
  /** A real category id, or `UNCATEGORIZED_ID` for tasks with no category. */
  id: string;
  name: string;
  color: string;
  total: number;
  completed: number;
  remaining: number;
  percentage: number;
};

export type StatisticsViewData = {
  parents: ScopeCounts;
  subtasks: ScopeCounts;
  activity: ActivityPoint[];
  activityTotals: { completed: number; reopened: number };
  /** Completions since the configured week start, from the daily series. */
  completedThisWeek: number;
  categoryBreakdown: CategoryBreakdownRow[];
  /** The window on show: presets, custom dates, and whether the chart is weekly. */
  range: ActivityRange;
  momentum: MomentumSummary;
  weekdays: WeekdayActivity[];
  workload: WorkloadSummary;
  goals: GoalDTO[];
  habits: HabitsSummary;
  correlation: CorrelationPoint[];
  habitOverlap: ActivityOverlap;
  goalLinkStats: { withGoal: ScopeCounts; withoutGoal: ScopeCounts };
};

const TAB_LABELS: { id: StatisticsTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "tasks", label: "Tasks" },
  { id: "habits", label: "Habits" },
  { id: "goals", label: "Goals" },
];

const HABIT_COLOR = "#8b5cf6";
const COMPLETED_COLOR = "hsl(var(--primary))";
const REMAINING_COLOR = "hsl(var(--muted-foreground))";

function Tile({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "primary" | "danger";
}) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2.5">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd
        className={cn(
          "mt-1 text-xl font-semibold leading-none tabular-nums",
          tone === "primary" && "text-primary",
          tone === "danger" && "text-destructive",
        )}
      >
        {value}
      </dd>
      {hint ? <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Card({
  title,
  caption,
  aside,
  children,
  className,
}: {
  title: string;
  caption?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col rounded-lg border border-border bg-card p-4", className)}>
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          {caption ? <p className="text-xs text-muted-foreground">{caption}</p> : null}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

function MiniStat({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "default" | "primary" | "danger";
}) {
  return (
    <div className="rounded-md border border-border bg-background/50 px-2.5 py-2">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          "mt-0.5 text-base font-semibold leading-none tabular-nums",
          tone === "primary" && "text-primary",
          tone === "danger" && "text-destructive",
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-1 text-[10px] leading-snug text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function GoalLinkRow({
  label,
  counts,
  color,
}: {
  label: string;
  counts: ScopeCounts;
  color: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {counts.completed}/{counts.total} done · {counts.percentage}%
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full"
          style={{ width: `${counts.percentage}%`, backgroundColor: color }}
        />
      </div>
      <p className="text-[11px] text-muted-foreground">
        {counts.total === 0 ? "Nothing in this bucket." : `${counts.remaining} open`}
      </p>
    </div>
  );
}

/** Rows of the category table, keeping only categories that hold work. */
function openWorkByCategory(rows: readonly CategoryBreakdownRow[]): DonutSlice[] {
  const working = rows.filter((row) => row.remaining > 0).sort((a, b) => b.remaining - a.remaining);
  const top = working.slice(0, 6);
  const rest = working.slice(6);

  const slices: DonutSlice[] = top.map((row) => ({
    name: row.name,
    value: row.remaining,
    color: row.color,
  }));

  if (rest.length > 0) {
    slices.push({
      name: `Other (${rest.length})`,
      value: rest.reduce((sum, row) => sum + row.remaining, 0),
      color: "hsl(var(--muted-foreground))",
    });
  }

  return slices;
}

/**
 * Presets cover the common windows; this covers everything else.
 *
 * The chosen dates travel in the URL (`?from=&to=`), exactly like a preset, so
 * the page stays server-rendered and shareable.
 */
function CustomRangePicker({
  range,
  today,
  tab,
}: {
  range: ActivityRange;
  today: string;
  tab: StatisticsTab;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const active = range.preset === null;

  function handleOpenChange(next: boolean) {
    setOpen(next);
    // Reopening starts from the window on screen, not from an abandoned edit.
    if (next) {
      setFrom(range.from);
      setTo(range.to);
    }
  }

  function apply() {
    if (!from || !to) return;
    const [start, end] = from <= to ? [from, to] : [to, from];
    setOpen(false);
    const tabQuery = tab === "overview" ? "" : `&tab=${tab}`;
    router.push(`/statistics?from=${start}&to=${end}${tabQuery}`);
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex items-center gap-1 rounded px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
            active && "bg-accent font-medium text-foreground",
          )}
        >
          <CalendarRange className="h-3.5 w-3.5" />
          {active ? range.label : "Custom"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3">
        <div className="space-y-1">
          <Label htmlFor="statistics-range-from" className="text-xs">
            From
          </Label>
          <Input
            id="statistics-range-from"
            type="date"
            value={from}
            max={today}
            onChange={(event) => setFrom(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="statistics-range-to" className="text-xs">
            To
          </Label>
          <Input
            id="statistics-range-to"
            type="date"
            value={to}
            max={today}
            onChange={(event) => setTo(event.target.value)}
          />
        </div>
        <p className="text-[11px] leading-snug text-muted-foreground">
          Up to {ACTIVITY_RANGE_MAX_DAYS} days, never past today. Longer windows are charted
          per week.
        </p>
        <Button size="sm" className="w-full" onClick={apply} disabled={!from || !to}>
          Apply range
        </Button>
      </PopoverContent>
    </Popover>
  );
}

export function StatisticsView({
  data,
  tab,
  today,
  scopeLabel,
  weekStartsOn,
}: {
  data: StatisticsViewData;
  tab: StatisticsTab;
  today: string;
  scopeLabel: string;
  weekStartsOn: number;
}) {
  const {
    parents,
    subtasks,
    activity,
    activityTotals,
    categoryBreakdown,
    range,
    completedThisWeek,
    momentum,
    weekdays,
    workload,
    goals,
    habits,
    correlation,
    habitOverlap,
    goalLinkStats,
  } = data;

  // The configured week start is used for the "this week" figure.
  const weekStart = startOfWeek(today, weekStartsOn);
  const rangeQuery =
    range.preset !== null
      ? `range=${range.preset}`
      : `from=${range.from}&to=${range.to}`;
  const tabHref = (next: StatisticsTab) =>
    `/statistics?${rangeQuery}${next === "overview" ? "" : `&tab=${next}`}`;
  const rangeHref = (days: number) =>
    `/statistics?range=${days}${tab === "overview" ? "" : `&tab=${tab}`}`;

  const habitActivityPoints: ActivityPoint[] = correlation.map((point) => ({
    date: point.date,
    completed: point.habits,
    reopened: 0,
  }));
  const activeGoalRows = sortGoals(
    goals.filter((goal) => !goal.archived),
    "progress",
  ).map((goal) => {
    const completed = goalCompletedTaskCount(goal);
    return {
      name: goal.name,
      completed,
      open: Math.max(0, goal.taskCount - completed),
      percent: goalProgressPercent(goal),
    };
  });
  const goalHabitRows = goals
    .filter((goal) => !goal.archived)
    .map((goal) => {
      const linked = habits.items.filter((habit) => habit.goalId === goal.id);
      const checkIns = linked.reduce((sum, habit) => sum + habit.checkIns, 0);
      return { goal, habits: linked, checkIns };
    })
    .filter((row) => row.habits.length > 0);
  const completionSplit: DonutSlice[] = [
    { name: "Completed", value: parents.completed, color: COMPLETED_COLOR },
    { name: "Remaining", value: parents.remaining, color: REMAINING_COLOR },
  ];
  const openSlices = openWorkByCategory(categoryBreakdown);

  const goalSummary = summarizeGoals(goals);
  const goalOverview = sortGoals(
    goals.filter((goal) => !goal.archived),
    "progress",
  ).slice(0, 6);
  const categoryById = new Map(categoryBreakdown.map((row) => [row.id, row]));
  const goalById = new Map(goals.map((goal) => [goal.id, goal]));
  const habitSlices: DonutSlice[] = habits.items
    .filter((habit) => habit.checkIns > 0)
    .slice(0, 6)
    .map((habit) => {
      const goal = habit.goalId ? goalById.get(habit.goalId) : null;
      return {
        name: habit.title,
        value: habit.checkIns,
        color: goal?.color ?? HABIT_COLOR,
      };
    });

  const bestWeekday = weekdays.reduce<WeekdayActivity | null>(
    (best, day) =>
      day.completed > 0 && (!best || day.completed > best.completed) ? day : best,
    null,
  );
  const weekdayTotal = weekdays.reduce((sum, day) => sum + day.completed, 0);
  const maxWeekday = Math.max(1, ...weekdays.map((day) => day.completed));

  const changeTone = momentum.changePercent === null
    ? "default"
    : momentum.changePercent > 0
      ? "primary"
      : momentum.changePercent < 0
        ? "danger"
        : "default";
  const changeLabel =
    momentum.changePercent === null
      ? momentum.completed > 0
        ? "New"
        : "—"
      : `${momentum.changePercent > 0 ? "+" : ""}${momentum.changePercent}%`;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Statistics</h1>
          <p className="text-xs text-muted-foreground">
            {scopeLabel} · updated {formatMonthDay(today)}
          </p>
        </div>

        <nav
          aria-label="Activity window"
          className="flex flex-wrap items-center gap-1 rounded-md border border-border p-0.5"
        >
          {ACTIVITY_PRESETS.map((days) => (
            <Link
              key={days}
              href={rangeHref(days)}
              prefetch={false}
              aria-current={range.preset === days ? "page" : undefined}
              className={cn(
                "rounded px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                range.preset === days && "bg-accent font-medium text-foreground",
              )}
            >
              {days} days
            </Link>
          ))}
          <CustomRangePicker range={range} today={today} tab={tab} />
        </nav>
      </header>

      {/* Tabs ---------------------------------------------------------------- */}
      <nav
        role="tablist"
        aria-label="Statistics sections"
        className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1"
      >
        {TAB_LABELS.map((item) => {
          const active = tab === item.id;
          return (
            <Link
              key={item.id}
              href={tabHref(item.id)}
              prefetch={false}
              role="tab"
              aria-selected={active}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      {tab === "overview" ? (
        <>
          <section aria-labelledby="overview-heading" className="flex flex-col gap-2">
            <h2
              id="overview-heading"
              className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
            >
              Cross-view summary
            </h2>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
              <Tile
                label="Task completion"
                value={`${parents.percentage}%`}
                hint={`${parents.completed}/${parents.total} tasks`}
              />
              <Tile
                label="Completed (window)"
                value={momentum.completed}
                tone="primary"
                hint={`${momentum.averagePerDay} per day`}
              />
              <Tile
                label="Habit check-ins"
                value={habits.checkIns}
                hint={`${habits.tracked} tracked habits`}
              />
              <Tile
                label="Active goals"
                value={goalSummary.active}
                hint={`${goalSummary.completed} achieved`}
              />
              <Tile
                label="Goal progress"
                value={`${goalSummary.percent}%`}
                hint="across non-archived goals"
              />
              <Tile
                label="Overdue"
                value={workload.counts.overdue}
                tone={workload.counts.overdue > 0 ? "danger" : "default"}
              />
            </dl>
          </section>

          <div className="grid gap-3 lg:grid-cols-5">
            <Card
              title="Tasks vs habits"
              caption={`Co-movement over ${range.label}`}
              className="lg:col-span-3"
            >
              <CorrelationChart points={correlation} today={today} />
              <p className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
                {habitOverlap.both > 0
                  ? `${habitOverlap.both} day${habitOverlap.both === 1 ? "" : "s"} had both task completions and habit check-ins`
                  : "No day had both task completions and habit check-ins yet"}
                {habitOverlap.tasksOnly > 0
                  ? ` · ${habitOverlap.tasksOnly} task-only day${habitOverlap.tasksOnly === 1 ? "" : "s"}`
                  : ""}
                {habitOverlap.habitsOnly > 0
                  ? ` · ${habitOverlap.habitsOnly} habit-only day${habitOverlap.habitsOnly === 1 ? "" : "s"}`
                  : ""}
                {"."}
              </p>
            </Card>

            <Card
              title="Goal connection"
              caption="Goal-linked tasks vs tasks without a goal"
              className="lg:col-span-2"
            >
              <div className="flex flex-col gap-3">
                <GoalLinkRow
                  label="Tasks in a goal"
                  counts={goalLinkStats.withGoal}
                  color="hsl(var(--primary))"
                />
                <GoalLinkRow
                  label="Tasks without a goal"
                  counts={goalLinkStats.withoutGoal}
                  color="hsl(var(--muted-foreground))"
                />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border pt-3">
                <MiniStat
                  label="Goal-linked habits"
                  value={`${habits.linked}/${habits.total}`}
                />
                <MiniStat
                  label="Linked check-ins"
                  value={habits.linkedCheckIns}
                  hint={`${habits.unlinkedCheckIns} without a goal`}
                />
              </div>
            </Card>
          </div>

          <div className="grid gap-3 lg:grid-cols-5">
            <Card
              title="Goal progress"
              caption="Done versus open tasks per goal"
              className="lg:col-span-3"
              aside={
                <Link
                  href="/goals"
                  prefetch={false}
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  Manage goals
                </Link>
              }
            >
              {activeGoalRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No active goals yet. Create one on the Goals page to see this chart.
                </p>
              ) : (
                <GoalProgressChart goals={activeGoalRows} />
              )}
            </Card>

            <Card
              title="Habits linked to goals"
              caption="Which recurring habits feed a goal"
              className="lg:col-span-2"
              aside={
                <Link
                  href="/habits"
                  prefetch={false}
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  Habits tracker
                </Link>
              }
            >
              {goalHabitRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No habits are linked to a goal yet. Link one from a goal page or the habit
                  dialog to connect daily work to a long-term outcome.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {goalHabitRows.map(({ goal, habits: linked, checkIns }) => (
                    <li
                      key={goal.id}
                      className="rounded-md border border-border/70 px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2 text-sm">
                        <Link
                          href={goalPath(goal.slug)}
                          prefetch={false}
                          className="inline-flex min-w-0 flex-1 items-center gap-1.5 hover:underline"
                        >
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: goal.color }}
                          />
                          <span className="truncate">{goal.name}</span>
                        </Link>
                        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                          {checkIns} check-ins
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-muted-foreground">
                        {linked.map((habit) => habit.title).join(", ")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      ) : null}

      {tab === "tasks" ? (
        <>
      {/* Current state ------------------------------------------------------ */}
      <section aria-labelledby="now-heading" className="flex flex-col gap-2">
        <h2 id="now-heading" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Right now
        </h2>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          <Tile label="In scope" value={parents.total} hint={`${subtasks.total} subtasks`} />
          <Tile
            label="Completed"
            value={parents.completed}
            tone="primary"
            hint={`${activityTotals.completed} this period`}
          />
          <Tile label="Remaining" value={parents.remaining} />
          <Tile
            label="Overdue"
            value={workload.counts.overdue}
            tone={workload.counts.overdue > 0 ? "danger" : "default"}
            hint={`${workload.counts.dueToday} due today`}
          />
          <Tile label="Completion" value={`${parents.percentage}%`} hint="of top-level tasks" />
          <Tile
            label="This week"
            value={completedThisWeek}
            hint={`since ${formatMonthDay(weekStart)}`}
          />
        </dl>
      </section>

      {/* Composition and history -------------------------------------------- */}
      <div className="grid gap-3 lg:grid-cols-5">
        <Card
          title="Completion"
          caption="Finished versus still open"
          className="lg:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-center gap-5">
            <DonutChart
              data={completionSplit}
              centerValue={`${parents.percentage}%`}
              centerLabel="complete"
              emptyLabel="No tasks in scope"
            />
            <DonutLegend data={completionSplit} className="min-w-40 flex-1" />
          </div>

          <div className="mt-4 border-t border-border pt-3">
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-muted-foreground">Subtasks</span>
              <span className="tabular-nums text-muted-foreground">
                {subtasks.completed}/{subtasks.total}
              </span>
            </div>
            <Progress value={subtasks.percentage} className="mt-2 h-1.5" />
          </div>
        </Card>

        <Card
          title="History"
          caption={`Tasks completed per ${range.weekly ? "week" : "day"}, in your timezone · ${range.label}`}
          className="lg:col-span-3"
          aside={
            <span className="text-xs tabular-nums text-muted-foreground">
              {activityTotals.completed} completed
              {activityTotals.reopened > 0 ? ` · ${activityTotals.reopened} reopened` : ""}
            </span>
          }
        >
          <ActivityBarChart points={activity} today={today} />
          <p className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
            Recorded as it happens, so reopening a task today does not remove the day it was
            finished. {completedThisWeek} this week.
          </p>
        </Card>
      </div>

      {/* Momentum and weekday pattern -------------------------------------- */}
      <div className="grid gap-3 lg:grid-cols-5">
        <Card
          title="Momentum"
          caption={`Completed this window compared with the previous ${range.windowDays} day${range.windowDays === 1 ? "" : "s"}`}
          className="lg:col-span-3"
        >
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <MiniStat
              label="This period"
              value={momentum.completed}
              hint={`${momentum.averagePerDay} per day`}
              tone="primary"
            />
            <MiniStat label="Previous" value={momentum.previousCompleted} hint="same length" />
            <MiniStat
              label="Change"
              value={
                <span className="inline-flex items-center gap-1">
                  {momentum.changePercent === null ? (
                    momentum.completed > 0 ? (
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    )
                  ) : momentum.changePercent > 0 ? (
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : momentum.changePercent < 0 ? (
                    <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {changeLabel}
                </span>
              }
              tone={changeTone}
              hint="vs previous window"
            />
            <MiniStat
              label="Day streak"
              value={`${momentum.dayStreak}d`}
              hint="active days in a row"
            />
          </div>
          <p className="mt-3 border-t border-border pt-2 text-xs text-muted-foreground">
            {momentum.bestDay
              ? `Best day: ${formatMonthDay(momentum.bestDay.date)} with ${momentum.bestDay.completed} completed.`
              : "No completions in this window yet."}
            {activityTotals.reopened > 0
              ? ` ${activityTotals.reopened} task${activityTotals.reopened === 1 ? "" : "s"} reopened.`
              : ""}
          </p>
        </Card>

        <Card
          title="Weekdays"
          caption="When work gets finished"
          className="lg:col-span-2"
          aside={
            bestWeekday ? (
              <span className="text-xs text-muted-foreground">Best: {bestWeekday.label}</span>
            ) : null
          }
        >
          {weekdayTotal === 0 ? (
            <p className="text-sm text-muted-foreground">
              No completions in this window yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {weekdays.map((day) => (
                <li key={day.weekday} className="flex items-center gap-2 text-xs">
                  <span className="w-7 shrink-0 text-muted-foreground">{day.label}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <span
                      className={cn(
                        "block h-full rounded-full",
                        bestWeekday?.weekday === day.weekday ? "bg-primary" : "bg-primary/55",
                      )}
                      style={{ width: `${(day.completed / maxWeekday) * 100}%` }}
                    />
                  </span>
                  <span className="w-6 shrink-0 text-right tabular-nums">{day.completed}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Needs attention ---------------------------------------------------- */}
      <Card
        title="Needs attention"
        caption="Workload health and the tasks that are waiting the longest"
        aside={
          <Link
            href="/tasks"
            prefetch={false}
            className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Open All Tasks
          </Link>
        }
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <MiniStat
            label="Overdue"
            value={workload.counts.overdue}
            tone={workload.counts.overdue > 0 ? "danger" : "default"}
          />
          <MiniStat label="Due today" value={workload.counts.dueToday} />
          <MiniStat label="Next 7 days" value={workload.counts.dueNext7Days} />
          <MiniStat label="Unscheduled" value={workload.counts.unscheduled} />
          <MiniStat label="Pinned" value={workload.counts.pinned} />
        </div>

        <div className="mt-4 grid gap-4 border-t border-border pt-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <h3 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Overdue ({workload.counts.overdue})
            </h3>
            {workload.overdue.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nothing overdue. Nice.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {workload.overdue.map((task) => {
                  const category = task.categoryId ? categoryById.get(task.categoryId) : null;
                  const goal = task.goalId ? goalById.get(task.goalId) : null;
                  return (
                    <li
                      key={task.id}
                      className="flex items-center gap-2 rounded-md border border-border/70 px-2 py-1.5 text-xs"
                    >
                      {category ? (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: category.color }}
                        />
                      ) : null}
                      <span className="min-w-0 flex-1 truncate">{task.title}</span>
                      {goal ? (
                        <span className="hidden shrink-0 items-center gap-1 text-[10px] text-muted-foreground sm:inline-flex">
                          <Target
                            className="h-3 w-3"
                            style={{ color: goal.color }}
                            aria-hidden="true"
                          />
                          {goal.name}
                        </span>
                      ) : null}
                      {task.date ? (
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {formatMonthDay(task.date)}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <h3 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              Oldest open
            </h3>
            {workload.oldestOpen.length === 0 ? (
              <p className="text-xs text-muted-foreground">No open tasks.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {workload.oldestOpen.map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center gap-2 rounded-md border border-border/70 px-2 py-1.5 text-xs"
                  >
                    <span className="min-w-0 flex-1 truncate">{task.title}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {task.ageDays}d old
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Card>
        </>
      ) : null}

      {tab === "overview" ? (
        <>
      {/* Goals and habits ---------------------------------------------------- */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card
          title="Goals"
          caption="Progress across active and achieved goals"
          aside={
            <Link
              href="/goals"
              prefetch={false}
              className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Manage goals
            </Link>
          }
        >
          {goals.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No goals yet.{" "}
              <Link href="/goals" prefetch={false} className="font-medium text-foreground underline">
                Create a goal
              </Link>{" "}
              and attach tasks or habits.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                <MiniStat label="Active" value={goalSummary.active} />
                <MiniStat label="Achieved" value={goalSummary.completed} tone="primary" />
                <MiniStat label="Archived" value={goalSummary.archived} />
              </div>
              {goalOverview.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  Every goal is archived.
                </p>
              ) : (
                <ul className="mt-3 flex flex-col gap-3">
                  {goalOverview.map((goal) => {
                    const completed = goalCompletedTaskCount(goal);
                    const percent = goalProgressPercent(goal);
                    const achieved = goalStatus(goal) === "completed";
                    return (
                      <li key={goal.id} className="flex flex-col gap-1">
                        <div className="flex items-center gap-2 text-sm">
                          <Link
                            href={goalPath(goal.slug)}
                            prefetch={false}
                            className="inline-flex min-w-0 flex-1 items-center gap-1.5 rounded-sm hover:underline"
                          >
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: goal.color }}
                            />
                            <span className="truncate">{goal.name}</span>
                            {achieved ? (
                              <CheckCircle2
                                className="h-3.5 w-3.5 shrink-0 text-primary"
                                aria-label="Achieved"
                              />
                            ) : null}
                          </Link>
                          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                            {completed}/{goal.taskCount} · {percent}%
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${percent}%`, backgroundColor: goal.color }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </Card>

        <Card
          title="Habits"
          caption="Recurring check-ins inside this window"
          aside={
            <Link
              href="/habits"
              prefetch={false}
              className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Habits tracker
            </Link>
          }
        >
          {habits.total === 0 ? (
            <p className="text-sm text-muted-foreground">
              No habits yet.{" "}
              <Link href="/habits" prefetch={false} className="font-medium text-foreground underline">
                Create a habit
              </Link>{" "}
              so daily work shows up here.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                <MiniStat label="Tracked" value={`${habits.tracked}/${habits.total}`} />
                <MiniStat label="Goal-linked" value={habits.linked} />
                <MiniStat
                  label="Check-ins"
                  value={habits.checkIns}
                  tone="primary"
                  hint="this window"
                />
              </div>
              <ul className="mt-3 flex flex-col gap-1">
                {habits.items.map((habit) => {
                  const goal = habit.goalId ? goalById.get(habit.goalId) : null;
                  return (
                    <li
                      key={habit.id}
                      className="flex items-center gap-2 rounded-md border border-border/70 px-2 py-1.5 text-xs"
                    >
                      <Repeat
                        className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {habit.title}
                        {habit.paused ? (
                          <span className="text-muted-foreground"> · paused</span>
                        ) : null}
                      </span>
                      {goal ? (
                        <span className="hidden shrink-0 items-center gap-1 text-[10px] text-muted-foreground sm:inline-flex">
                          <Target
                            className="h-3 w-3"
                            style={{ color: goal.color }}
                            aria-hidden="true"
                          />
                          {goal.name}
                        </span>
                      ) : null}
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {habit.checkIns}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Card>
      </div>
        </>
      ) : null}

      {tab === "tasks" ? (
        <>
      {/* Categories ---------------------------------------------------------- */}
      <Card
        title="Categories"
        caption="Share of the remaining work, and progress per category"
      >
        {categoryBreakdown.length === 0 ? (
          <p className="text-sm text-muted-foreground">No tasks to summarise yet.</p>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[200px_1fr]">
            <div className="flex flex-col items-center gap-3">
              <DonutChart
                data={openSlices}
                centerValue={String(parents.remaining)}
                centerLabel="open"
                emptyLabel="Nothing open"
              />
              <p className="text-center text-[11px] text-muted-foreground">
                {parents.remaining === 0
                  ? "Everything in scope is done."
                  : `across ${openSlices.length} ${openSlices.length === 1 ? "category" : "categories"}`}
              </p>
            </div>

            <div className="-mx-1 overflow-x-auto">
              <table className="w-full min-w-[28rem] border-collapse text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th scope="col" className="px-1 pb-2 font-medium">
                      Category
                    </th>
                    <th scope="col" className="px-1 pb-2 text-right font-medium">
                      Done
                    </th>
                    <th scope="col" className="w-1/3 px-1 pb-2 font-medium">
                      Progress
                    </th>
                    <th scope="col" className="px-1 pb-2 text-right font-medium">
                      Open
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {categoryBreakdown.map((row) => (
                    <tr key={row.id ?? "none"} className="border-t border-border">
                      <td className="max-w-52 px-1 py-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: row.color }}
                          />
                          <span className="truncate">{row.name}</span>
                        </span>
                      </td>
                      <td className="px-1 py-2 text-right tabular-nums text-muted-foreground">
                        {row.completed}/{row.total}
                      </td>
                      <td className="px-1 py-2">
                        <span className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-muted"
                          >
                            <span
                              className="block h-full rounded-full bg-primary"
                              style={{ width: `${row.percentage}%` }}
                            />
                          </span>
                          <span className="w-10 shrink-0 text-right tabular-nums text-muted-foreground">
                            {row.percentage}%
                          </span>
                        </span>
                      </td>
                      <td
                        className={cn(
                          "px-1 py-2 text-right tabular-nums",
                          row.remaining > 0 ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        {row.remaining}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>
        </>
      ) : null}

      {tab === "habits" ? (
        <>
          <section aria-labelledby="habits-heading" className="flex flex-col gap-2">
            <h2
              id="habits-heading"
              className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
            >
              Habits
            </h2>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Tile label="Tracked" value={`${habits.tracked}/${habits.total}`} hint="not paused" />
              <Tile
                label="Goal-linked"
                value={habits.linked}
                hint={`${habits.linkedCheckIns} check-ins`}
              />
              <Tile
                label="Check-ins"
                value={habits.checkIns}
                tone="primary"
                hint={range.label}
              />
              <Tile
                label="Avg per day"
                value={Math.round((habits.checkIns / Math.max(1, range.windowDays)) * 100) / 100}
                hint="check-ins / day"
              />
            </dl>
          </section>

          <div className="grid gap-3 lg:grid-cols-5">
            <Card
              title="Habit check-ins"
              caption={`Habit days completed per ${range.weekly ? "week" : "day"} · ${range.label}`}
              className="lg:col-span-3"
            >
              <ActivityBarChart
                points={habitActivityPoints}
                today={today}
                completedLabel="habit check-ins"
              />
              <p className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
                Habit days are counted from the habit completion history, separately from task
                completions. The Overview tab shows how often they land on the same day.
              </p>
            </Card>

            <Card
              title="Check-in share"
              caption="Which habits are getting done"
              className="lg:col-span-2"
            >
              {habitSlices.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No habit check-ins in this window yet.
                </p>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-4">
                  <DonutChart
                    data={habitSlices}
                    centerValue={String(habits.checkIns)}
                    centerLabel="check-ins"
                    emptyLabel="No check-ins"
                  />
                  <DonutLegend data={habitSlices} className="min-w-36 flex-1" />
                </div>
              )}
            </Card>
          </div>

          <Card
            title="Habits in this window"
            caption="Check-ins per habit and the goal it feeds"
            aside={
              <Link
                href="/habits"
                prefetch={false}
                className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                Open habits tracker
              </Link>
            }
          >
            {habits.total === 0 ? (
              <p className="text-sm text-muted-foreground">
                No habits yet.{" "}
                <Link
                  href="/habits"
                  prefetch={false}
                  className="font-medium text-foreground underline"
                >
                  Create a habit
                </Link>{" "}
                to see it here.
              </p>
            ) : (
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full min-w-[26rem] border-collapse text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                      <th scope="col" className="px-1 pb-2 font-medium">
                        Habit
                      </th>
                      <th scope="col" className="px-1 pb-2 font-medium">
                        Goal
                      </th>
                      <th scope="col" className="px-1 pb-2 text-right font-medium">
                        Check-ins
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {habits.items.map((habit) => {
                      const goal = habit.goalId ? goalById.get(habit.goalId) : null;
                      return (
                        <tr key={habit.id} className="border-t border-border">
                          <td className="max-w-64 px-1 py-2">
                            <span className="flex min-w-0 items-center gap-2">
                              <Repeat
                                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span className="truncate">{habit.title}</span>
                              {habit.paused ? (
                                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                                  paused
                                </span>
                              ) : null}
                            </span>
                          </td>
                          <td className="px-1 py-2">
                            {goal ? (
                              <Link
                                href={goalPath(goal.slug)}
                                prefetch={false}
                                className="inline-flex min-w-0 items-center gap-1.5 hover:underline"
                              >
                                <span
                                  aria-hidden="true"
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: goal.color }}
                                />
                                <span className="truncate">{goal.name}</span>
                              </Link>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-1 py-2 text-right tabular-nums">
                            {habit.checkIns}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}

      {tab === "goals" ? (
        <>
          <section aria-labelledby="goals-heading" className="flex flex-col gap-2">
            <h2
              id="goals-heading"
              className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
            >
              Goals
            </h2>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
              <Tile label="Active" value={goalSummary.active} />
              <Tile label="Achieved" value={goalSummary.completed} tone="primary" />
              <Tile label="Archived" value={goalSummary.archived} />
              <Tile
                label="Avg completion"
                value={`${goalSummary.percent}%`}
                hint={`${goalSummary.completedTasks}/${goalSummary.totalTasks} goal tasks`}
              />
              <Tile label="Goal tasks open" value={goalSummary.openTasks} />
              <Tile
                label="Habits linked"
                value={habits.linked}
                hint={`${habits.linkedCheckIns} check-ins`}
              />
            </dl>
          </section>

          <Card
            title="Goal progress"
            caption="Done versus open tasks per non-archived goal"
            aside={
              <Link
                href="/goals"
                prefetch={false}
                className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                Manage goals
              </Link>
            }
          >
            {activeGoalRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No active goals yet. Create one on the Goals page to see this chart.
              </p>
            ) : (
              <GoalProgressChart goals={activeGoalRows} />
            )}
          </Card>

          <Card title="All goals" caption="Progress, tasks and linked habit check-ins">
            {goals.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No goals yet.{" "}
                <Link
                  href="/goals"
                  prefetch={false}
                  className="font-medium text-foreground underline"
                >
                  Create a goal
                </Link>{" "}
                and attach tasks or habits.
              </p>
            ) : (
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full min-w-[34rem] border-collapse text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                      <th scope="col" className="px-1 pb-2 font-medium">
                        Goal
                      </th>
                      <th scope="col" className="px-1 pb-2 font-medium">
                        Status
                      </th>
                      <th scope="col" className="px-1 pb-2 text-right font-medium">
                        Tasks
                      </th>
                      <th scope="col" className="w-1/4 px-1 pb-2 font-medium">
                        Progress
                      </th>
                      <th scope="col" className="px-1 pb-2 text-right font-medium">
                        Habit check-ins
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortGoals(goals, "progress").map((goal) => {
                      const completed = goalCompletedTaskCount(goal);
                      const percent = goalProgressPercent(goal);
                      const status = goalStatus(goal);
                      const linked = habits.items.filter((habit) => habit.goalId === goal.id);
                      const checkIns = linked.reduce((sum, habit) => sum + habit.checkIns, 0);
                      return (
                        <tr key={goal.id} className="border-t border-border">
                          <td className="max-w-56 px-1 py-2">
                            <Link
                              href={goalPath(goal.slug)}
                              prefetch={false}
                              className="inline-flex min-w-0 items-center gap-1.5 hover:underline"
                            >
                              <span
                                aria-hidden="true"
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: goal.color }}
                              />
                              <span className="truncate">{goal.name}</span>
                            </Link>
                          </td>
                          <td className="px-1 py-2">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                                status === "completed"
                                  ? "bg-primary/15 text-primary"
                                  : status === "archived"
                                    ? "bg-muted text-muted-foreground"
                                    : "border border-border text-muted-foreground",
                              )}
                            >
                              {status === "completed" ? (
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              ) : null}
                              {status === "completed"
                                ? "Achieved"
                                : status === "archived"
                                  ? "Archived"
                                  : "Active"}
                            </span>
                          </td>
                          <td className="px-1 py-2 text-right tabular-nums text-muted-foreground">
                            {completed}/{goal.taskCount}
                          </td>
                          <td className="px-1 py-2">
                            <span className="flex items-center gap-2">
                              <span
                                aria-hidden="true"
                                className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-muted"
                              >
                                <span
                                  className="block h-full rounded-full"
                                  style={{ width: `${percent}%`, backgroundColor: goal.color }}
                                />
                              </span>
                              <span className="w-9 shrink-0 text-right tabular-nums text-muted-foreground">
                                {percent}%
                              </span>
                            </span>
                          </td>
                          <td className="px-1 py-2 text-right tabular-nums">
                            {linked.length > 0 ? checkIns : <span className="text-muted-foreground">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card
              title="Goal-linked tasks vs no goal"
              caption="Does having a goal change completion?"
            >
              <div className="flex flex-col gap-3">
                <GoalLinkRow
                  label="Tasks in a goal"
                  counts={goalLinkStats.withGoal}
                  color="hsl(var(--primary))"
                />
                <GoalLinkRow
                  label="Tasks without a goal"
                  counts={goalLinkStats.withoutGoal}
                  color="hsl(var(--muted-foreground))"
                />
              </div>
            </Card>

            <Card title="Habits feeding goals" caption="Recurring habits linked to a goal">
              {goalHabitRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No habits are linked to a goal yet.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {goalHabitRows.map(({ goal, habits: linked, checkIns }) => (
                    <li
                      key={goal.id}
                      className="rounded-md border border-border/70 px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2 text-sm">
                        <Link
                          href={goalPath(goal.slug)}
                          prefetch={false}
                          className="inline-flex min-w-0 flex-1 items-center gap-1.5 hover:underline"
                        >
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: goal.color }}
                          />
                          <span className="truncate">{goal.name}</span>
                        </Link>
                        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                          {checkIns} check-ins
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-muted-foreground">
                        {linked.map((habit) => habit.title).join(", ")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
