/**
 * Magic Task — the "what should I do now?" draw.
 *
 * Pure, so the candidate rules and the draw itself can be tested without a DOM
 * or a database: the page hands in the tasks, the view renders whatever was
 * picked.
 *
 * Only **open** work is a candidate. A finished task is not something to focus
 * on, a habit instance is configured on the habits page (it is quarantined to
 * Today, see `lib/views.ts`), and an open subtask under a completed parent is a
 * row the task list would never show — completing a parent completes its
 * subtasks, so such a row is either mid-refresh or stale data. None of them can
 * be drawn.
 */

import { matchesCategory } from "@/lib/filters";
import { candidateWeight, weightedPickIndex } from "@/lib/goals";
import type { TaskDTO } from "@/types/kairos";

/** What a drawn task is: a top-level task, or one of its subtasks. */
export type MagicKind = "parent" | "subtask";

/** The kind filter; `"any"` draws from both parents and subtasks. */
export type MagicTypeFilter = "any" | MagicKind;

export type MagicFilters = {
  /**
   * A real category id, `UNCATEGORIZED_ID` (the bucket for tasks with no
   * category) or `null` for every category — the same convention the task list
   * uses (see `lib/categories.ts`).
   */
  categoryId: string | null;
  type: MagicTypeFilter;
};

export const DEFAULT_MAGIC_FILTERS: MagicFilters = { categoryId: null, type: "any" };

/**
 * One drawable piece of work, flattened out of the task tree.
 *
 * Subtasks live inside their parent's `subtasks` array, so a subtask candidate
 * carries its parent's title along: the card has to say *where* the work sits,
 * and the parent's category is the subtask's category.
 */
export type MagicCandidate = {
  id: string;
  title: string;
  notes: string | null;
  categoryId: string | null;
  /** The goal this work serves (a subtask carries its parent's goal), or `null`. */
  goalId: string | null;
  /**
   * How much this candidate pulls the draw — the goal's weight, or the baseline
   * `DEFAULT_GOAL_WEIGHT` when it has no goal. See `weightedPickIndex`.
   */
  weight: number;
  kind: MagicKind;
  /** The parent task, for a subtask; `null` for a top-level task. */
  parentId: string | null;
  parentTitle: string | null;
  scheduledDate: string | null;
  dueDate: string | null;
  /** Subtask progress of a top-level task; ignored for a subtask. */
  subtasksDone: number;
  subtasksTotal: number;
};

/** Goal id → weight, for the goals that exist in the workspace. */
export type MagicGoalWeights = Readonly<Record<string, number>>;

/**
 * Every task the draw may return, given the filters.
 *
 * `tasks` is the top-level task list (the shape the workspace pages read); a
 * subtask is reached through its parent, which is also how its category and its
 * "is it still open?" state are decided.
 */
export function magicCandidates(
  tasks: readonly TaskDTO[],
  filters: MagicFilters = DEFAULT_MAGIC_FILTERS,
  goalWeights: MagicGoalWeights = {},
): MagicCandidate[] {
  const candidates: MagicCandidate[] = [];
  const wantParents = filters.type === "any" || filters.type === "parent";
  const wantSubtasks = filters.type === "any" || filters.type === "subtask";

  for (const task of tasks) {
    if (task.habitId) continue;
    if (!matchesCategory(task, filters.categoryId)) continue;

    const open = task.status === "TODO";
    const goalId = task.goalId ?? null;
    const weight = candidateWeight(goalId, goalWeights);

    if (wantParents && open) {
      const done = task.subtasks.filter((subtask) => subtask.status === "DONE").length;
      candidates.push({
        id: task.id,
        title: task.title,
        notes: task.notes,
        categoryId: task.categoryId,
        goalId,
        weight,
        kind: "parent",
        parentId: null,
        parentTitle: null,
        scheduledDate: task.scheduledDate,
        dueDate: task.dueDate,
        subtasksDone: done,
        subtasksTotal: task.subtasks.length,
      });
    }

    if (!wantSubtasks || !open) continue;

    for (const subtask of task.subtasks) {
      if (subtask.status !== "TODO") continue;
      candidates.push({
        id: subtask.id,
        title: subtask.title,
        notes: null,
        categoryId: task.categoryId,
        goalId,
        // A subtask carries its parent's goal, so it is weighted like the work
        // it belongs to.
        weight,
        kind: "subtask",
        parentId: task.id,
        parentTitle: task.title,
        scheduledDate: task.scheduledDate,
        dueDate: task.dueDate,
        subtasksDone: 0,
        subtasksTotal: 0,
      });
    }
  }

  return candidates;
}

/**
 * Draw one candidate at random.
 *
 * `random` is injectable so the draw is testable; `excludeId` is what "pick
 * another" uses, and it falls back to the whole pool when the only candidate is
 * the one already on screen — a button that does nothing would be worse than
 * showing the same single task again.
 */
export function pickMagicCandidate(
  candidates: readonly MagicCandidate[],
  options: { random?: () => number; excludeId?: string | null } = {},
): MagicCandidate | null {
  const { random = Math.random, excludeId = null } = options;
  const withoutCurrent =
    excludeId === null ? candidates : candidates.filter((candidate) => candidate.id !== excludeId);
  const pool = withoutCurrent.length > 0 ? withoutCurrent : candidates;
  if (pool.length === 0) return null;

  // Weighted: a candidate's interval is proportional to its goal's weight. With
  // every weight at the baseline this is the plain uniform draw it used to be.
  const index = weightedPickIndex(
    pool.map((candidate) => candidate.weight),
    random,
  );
  return pool[Math.max(0, index)];
}
