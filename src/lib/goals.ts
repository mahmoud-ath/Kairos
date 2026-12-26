/**
 * Goals — what a set of tasks is *for*.
 *
 * A task may point at one goal (subtasks inherit their parent's, like their
 * category). The goal carries a **weight**: how strongly its tasks pull the
 * Magic Task draw. Weight 1 is the baseline every task without a goal gets, so
 * setting a goal's weight above 1 makes its work more likely to be drawn — and
 * nothing can make a task impossible to draw.
 *
 * Everything here is pure: the database rules live in the services, and the
 * weighted draw is a plain function so it can be pinned by unit tests.
 */

/** Key for tasks with no goal; mirrors `UNCATEGORIZED_ID` in `lib/categories.ts`. */
export const UNASSIGNED_GOAL_ID = "__no_goal__";

/** Longest accepted "why" note on a goal. */
export const GOAL_DESCRIPTION_MAX_LENGTH = 500;

/** Longest goal slug generated from a name. */
export const GOAL_SLUG_MAX_LENGTH = 40;

/**
 * A URL-friendly form of a goal name: "Ship the landing page" → "ship-the-landing-page".
 *
 * Presentation only: the database id stays the real key, so renaming a goal only
 * changes its link. Names that slugify to nothing fall back to "goal".
 */
export function goalSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, GOAL_SLUG_MAX_LENGTH)
    .replace(/-+$/g, "");
  return slug || "goal";
}

/** Unique slugs for every goal of one account, keyed by id (display order). */
export function goalSlugMap(
  goals: readonly { id: string; name: string }[],
): Map<string, string> {
  const used = new Set<string>();
  const slugs = new Map<string, string>();

  for (const goal of goals) {
    const base = goalSlug(goal.name);
    let candidate = base;
    let suffix = 2;
    while (used.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    used.add(candidate);
    slugs.set(goal.id, candidate);
  }

  return slugs;
}

/** The path a goal's detail page lives at. */
export function goalPath(slug: string): string {
  return `/goals/${encodeURIComponent(slug)}`;
}

/** The three things a goal's status can be, derived rather than stored. */
export const GOAL_STATUSES = ["active", "completed", "archived"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

/** The order the Goals page can sort cards in. */
export const GOAL_SORTS = ["default", "progress", "name", "newest"] as const;
export type GoalSort = (typeof GOAL_SORTS)[number];

/** The minimum a goal needs for its progress to be computed. */
export type GoalProgressLike = {
  taskCount: number;
  openTaskCount: number;
  archived?: boolean;
};

/** How many of a goal's tasks are done. Never negative or more than total. */
export function goalCompletedTaskCount(
  goal: Pick<GoalProgressLike, "taskCount" | "openTaskCount">,
): number {
  if (!Number.isFinite(goal.taskCount) || goal.taskCount <= 0) return 0;
  const open = Number.isFinite(goal.openTaskCount) ? goal.openTaskCount : 0;
  return Math.min(goal.taskCount, Math.max(0, goal.taskCount - open));
}

/** Share of a goal's tasks that are done, 0–100. Empty goals are at 0%. */
export function goalProgressPercent(
  goal: Pick<GoalProgressLike, "taskCount" | "openTaskCount">,
): number {
  if (!Number.isFinite(goal.taskCount) || goal.taskCount <= 0) return 0;
  return Math.round((goalCompletedTaskCount(goal) / goal.taskCount) * 100);
}

/**
 * A goal is achieved when it has at least one task and every task is done.
 *
 * Completion is derived from the tasks, never stored: ticking the last open task
 * off is what finishes the goal (and reopening one makes it active again).
 */
export function goalIsAchieved(goal: Pick<GoalProgressLike, "taskCount" | "openTaskCount">): boolean {
  return goal.taskCount > 0 && goalCompletedTaskCount(goal) === goal.taskCount;
}

/** Archived wins over achieved: an archived goal is shown as archived. */
export function goalStatus(goal: GoalProgressLike): GoalStatus {
  if (goal.archived) return "archived";
  return goalIsAchieved(goal) ? "completed" : "active";
}

/** Count goals per status, for the filter pills. */
export function goalStatusCounts(
  goals: readonly GoalProgressLike[],
): Record<GoalStatus, number> {
  const counts: Record<GoalStatus, number> = { active: 0, completed: 0, archived: 0 };
  for (const goal of goals) counts[goalStatus(goal)] += 1;
  return counts;
}

/** Goals whose derived status matches the chosen pill. */
export function filterGoals<T extends GoalProgressLike>(
  goals: readonly T[],
  status: GoalStatus,
): T[] {
  return goals.filter((goal) => goalStatus(goal) === status);
}

/** Headline numbers for the KPI strip above the goal cards. */
export type GoalSummary = {
  total: number;
  active: number;
  completed: number;
  archived: number;
  openTasks: number;
  completedTasks: number;
  totalTasks: number;
  /** Overall completion across non-archived goals, 0–100. */
  percent: number;
};

export function summarizeGoals(goals: readonly GoalProgressLike[]): GoalSummary {
  const counts = goalStatusCounts(goals);
  let openTasks = 0;
  let completedTasks = 0;
  for (const goal of goals) {
    if (goal.archived) continue;
    openTasks += Math.max(0, goal.openTaskCount);
    completedTasks += goalCompletedTaskCount(goal);
  }
  const totalTasks = openTasks + completedTasks;
  return {
    ...counts,
    total: goals.length,
    openTasks,
    completedTasks,
    totalTasks,
    percent: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
  };
}

/** Sort goals for the Goals page; `default` keeps the server's position order. */
export function sortGoals<
  T extends GoalProgressLike & { name: string; createdAt: string },
>(goals: readonly T[], sort: GoalSort): T[] {
  const copy = [...goals];
  if (sort === "name") {
    return copy.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }
  if (sort === "newest") {
    return copy.sort(
      (a, b) =>
        Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  }
  if (sort === "progress") {
    return copy.sort(
      (a, b) =>
        goalProgressPercent(b) - goalProgressPercent(a) ||
        goalCompletedTaskCount(b) - goalCompletedTaskCount(a) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  }
  return copy;
}

/** Weight bounds accepted by the UI, the Zod schemas and the database writer. */
export const GOAL_WEIGHT_MIN = 1;
export const GOAL_WEIGHT_MAX = 10;

/** The weight a task without a goal gets in the Magic Task draw. */
export const DEFAULT_GOAL_WEIGHT = GOAL_WEIGHT_MIN;

/** The colours a new goal cycles through (same palette as categories). */
export const GOAL_COLORS = [
  "#22c55e",
  "#0ea5e9",
  "#8b5cf6",
  "#ec4899",
  "#f97316",
  "#eab308",
  "#14b8a6",
  "#ef4444",
  "#64748b",
] as const;

/** Clamp any number to a usable weight; an unusable value falls back to the baseline. */
export function clampGoalWeight(value: unknown): number {
  const weight = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : NaN;
  if (!Number.isFinite(weight)) return DEFAULT_GOAL_WEIGHT;
  return Math.min(GOAL_WEIGHT_MAX, Math.max(GOAL_WEIGHT_MIN, weight));
}

/**
 * The weight a candidate gets, given the goal it belongs to.
 *
 * A missing goal (or a goal that no longer exists) is the baseline — never 0,
 * so a filtered or deleted goal can never make work undrawable.
 */
export function candidateWeight(
  goalId: string | null | undefined,
  goalWeights: Readonly<Record<string, number>> | undefined,
): number {
  if (!goalId || !goalWeights) return DEFAULT_GOAL_WEIGHT;
  const weight = goalWeights[goalId];
  if (weight === undefined) return DEFAULT_GOAL_WEIGHT;
  return clampGoalWeight(weight);
}

/**
 * The weight lookup the Magic Task draw reads: goal id → weight.
 *
 * Built from the goal list so the draw and the Goals page read one source.
 */
export function goalWeightMap(goals: readonly { id: string; weight: number }[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const goal of goals) map[goal.id] = clampGoalWeight(goal.weight);
  return map;
}

/** The goal key for a task: its own goal id, or the unassigned bucket. */
export function goalKey(goalId: string | null | undefined): string {
  return goalId ?? UNASSIGNED_GOAL_ID;
}

/** True when this key is the "no goal" bucket. */
export function isUnassignedGoalKey(key: string | null | undefined): boolean {
  return key === UNASSIGNED_GOAL_ID;
}

/**
 * Human label for a goal filter value.
 *
 * `null` means "every goal" and has no row of its own, so it returns `null`.
 */
export function goalFilterLabel(
  goalId: string | null,
  goals: readonly { id: string; name: string }[],
): string | null {
  if (goalId === null) return null;
  if (isUnassignedGoalKey(goalId)) return "No goal";
  return goals.find((goal) => goal.id === goalId)?.name ?? null;
}

/**
 * Pick an index from a list of positive weights, proportionally.
 *
 * `random()` is injected (defaulting to `Math.random`) so the draw is testable:
 * each index owns an interval of width `weight / totalWeight`, and the value
 * `random() * totalWeight` selects the interval it lands in. When the weights
 * sum to zero (or are unusable) the draw falls back to a uniform pick rather
 * than returning nothing.
 *
 * Returns `-1` only for an empty list.
 */
export function weightedPickIndex(
  weights: readonly number[],
  random: () => number = Math.random,
): number {
  if (weights.length === 0) return -1;

  const safe = weights.map((weight) =>
    Number.isFinite(weight) && weight > 0 ? weight : 0,
  );
  const total = safe.reduce((sum, weight) => sum + weight, 0);
  const roll = clamp01(random());

  if (total <= 0) {
    // No usable weight anywhere: stay uniform so something is still drawn.
    return Math.min(safe.length - 1, Math.max(0, Math.floor(roll * safe.length)));
  }

  const target = roll * total;
  let cumulative = 0;
  for (let index = 0; index < safe.length; index += 1) {
    cumulative += safe[index];
    if (target < cumulative) return index;
  }
  // Only reachable when `random()` returns exactly 1 (or more): clamp to the end.
  return safe.length - 1;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
