import { describe, expect, it } from "vitest";

import {
  candidateWeight,
  clampGoalWeight,
  DEFAULT_GOAL_WEIGHT,
  filterGoals,
  GOAL_WEIGHT_MAX,
  GOAL_WEIGHT_MIN,
  goalCompletedTaskCount,
  goalFilterLabel,
  goalIsAchieved,
  goalKey,
  goalPath,
  goalProgressPercent,
  goalSlug,
  goalSlugMap,
  goalStatus,
  goalStatusCounts,
  goalWeightMap,
  isUnassignedGoalKey,
  sortGoals,
  summarizeGoals,
  UNASSIGNED_GOAL_ID,
  weightedPickIndex,
} from "@/lib/goals";

describe("goal weight", () => {
  it("clamps a weight into the allowed range", () => {
    expect(clampGoalWeight(1)).toBe(1);
    expect(clampGoalWeight(5)).toBe(5);
    expect(clampGoalWeight(0)).toBe(GOAL_WEIGHT_MIN);
    expect(clampGoalWeight(-3)).toBe(GOAL_WEIGHT_MIN);
    expect(clampGoalWeight(99)).toBe(GOAL_WEIGHT_MAX);
  });

  it("rounds and falls back to the baseline for nonsense", () => {
    expect(clampGoalWeight(2.6)).toBe(3);
    expect(clampGoalWeight(undefined)).toBe(DEFAULT_GOAL_WEIGHT);
    expect(clampGoalWeight("3")).toBe(DEFAULT_GOAL_WEIGHT);
    expect(clampGoalWeight(Number.NaN)).toBe(DEFAULT_GOAL_WEIGHT);
  });

  it("gives a task without a goal the baseline weight", () => {
    const weights = { "goal-a": 5 };
    expect(candidateWeight(null, weights)).toBe(DEFAULT_GOAL_WEIGHT);
    expect(candidateWeight(undefined, weights)).toBe(DEFAULT_GOAL_WEIGHT);
    expect(candidateWeight("goal-a", weights)).toBe(5);
  });

  it("falls back to the baseline for a goal that is not in the map", () => {
    expect(candidateWeight("gone", { "goal-a": 5 })).toBe(DEFAULT_GOAL_WEIGHT);
    expect(candidateWeight("goal-a", {})).toBe(DEFAULT_GOAL_WEIGHT);
    expect(candidateWeight("goal-a", undefined)).toBe(DEFAULT_GOAL_WEIGHT);
  });

  it("builds a weight map from the goal list", () => {
    expect(
      goalWeightMap([
        { id: "a", weight: 3 },
        { id: "b", weight: 0 },
        { id: "c", weight: 99 },
      ]),
    ).toEqual({ a: 3, b: GOAL_WEIGHT_MIN, c: GOAL_WEIGHT_MAX });
  });
});

describe("goal bucket keys", () => {
  it("maps a missing goal to the unassigned bucket", () => {
    expect(goalKey(null)).toBe(UNASSIGNED_GOAL_ID);
    expect(goalKey(undefined)).toBe(UNASSIGNED_GOAL_ID);
    expect(goalKey("goal-a")).toBe("goal-a");
    expect(isUnassignedGoalKey(UNASSIGNED_GOAL_ID)).toBe(true);
    expect(isUnassignedGoalKey("goal-a")).toBe(false);
  });

  it("labels a filter value, and nothing for 'every goal'", () => {
    const goals = [{ id: "goal-a", name: "Ship it" }];
    expect(goalFilterLabel(null, goals)).toBeNull();
    expect(goalFilterLabel("goal-a", goals)).toBe("Ship it");
    expect(goalFilterLabel(UNASSIGNED_GOAL_ID, goals)).toBe("No goal");
    expect(goalFilterLabel("missing", goals)).toBeNull();
  });
});

describe("goal progress and status", () => {
  it("counts completed tasks and clamps nonsense values", () => {
    expect(goalCompletedTaskCount({ taskCount: 4, openTaskCount: 1 })).toBe(3);
    expect(goalCompletedTaskCount({ taskCount: 0, openTaskCount: 0 })).toBe(0);
    expect(goalCompletedTaskCount({ taskCount: 2, openTaskCount: 9 })).toBe(0);
    expect(goalProgressPercent({ taskCount: 4, openTaskCount: 1 })).toBe(75);
    expect(goalProgressPercent({ taskCount: 0, openTaskCount: 0 })).toBe(0);
  });

  it("is achieved only when every task is done", () => {
    expect(goalIsAchieved({ taskCount: 3, openTaskCount: 0 })).toBe(true);
    expect(goalIsAchieved({ taskCount: 3, openTaskCount: 1 })).toBe(false);
    // An empty goal is not achieved; there is nothing to finish yet.
    expect(goalIsAchieved({ taskCount: 0, openTaskCount: 0 })).toBe(false);
  });

  it("derives active/completed/archived status, with archive winning", () => {
    expect(goalStatus({ taskCount: 2, openTaskCount: 1 })).toBe("active");
    expect(goalStatus({ taskCount: 2, openTaskCount: 0 })).toBe("completed");
    expect(goalStatus({ taskCount: 2, openTaskCount: 0, archived: true })).toBe("archived");
    expect(goalStatus({ taskCount: 0, openTaskCount: 0 })).toBe("active");
  });

  it("counts and filters goals by status", () => {
    const goals = [
      { id: "a", taskCount: 2, openTaskCount: 1 },
      { id: "b", taskCount: 2, openTaskCount: 0 },
      { id: "c", taskCount: 1, openTaskCount: 1, archived: true },
    ];
    expect(goalStatusCounts(goals)).toEqual({ active: 1, completed: 1, archived: 1 });
    expect(filterGoals(goals, "completed").map((goal) => goal.id)).toEqual(["b"]);
    expect(filterGoals(goals, "archived").map((goal) => goal.id)).toEqual(["c"]);
  });

  it("summarises active/completed work and ignores archived goals in totals", () => {
    const summary = summarizeGoals([
      { taskCount: 4, openTaskCount: 1 },
      { taskCount: 2, openTaskCount: 0 },
      { taskCount: 3, openTaskCount: 3, archived: true },
    ]);
    expect(summary).toMatchObject({
      total: 3,
      active: 1,
      completed: 1,
      archived: 1,
      openTasks: 1,
      completedTasks: 5,
      totalTasks: 6,
      percent: 83,
    });
  });

  it("sorts goals by default order, progress, name and newest", () => {
    const goals = [
      { id: "old", name: "Zeta", taskCount: 4, openTaskCount: 2, createdAt: "2026-01-01T00:00:00.000Z" },
      { id: "done", name: "Beta", taskCount: 2, openTaskCount: 0, createdAt: "2026-03-01T00:00:00.000Z" },
      { id: "new", name: "Alpha", taskCount: 4, openTaskCount: 1, createdAt: "2026-02-01T00:00:00.000Z" },
    ];
    expect(sortGoals(goals, "default").map((goal) => goal.id)).toEqual(["old", "done", "new"]);
    expect(sortGoals(goals, "progress").map((goal) => goal.id)).toEqual(["done", "new", "old"]);
    expect(sortGoals(goals, "name").map((goal) => goal.id)).toEqual(["new", "done", "old"]);
    expect(sortGoals(goals, "newest").map((goal) => goal.id)).toEqual(["done", "new", "old"]);
  });
});

describe("goal slugs", () => {
  it("builds a readable slug and falls back for empty names", () => {
    expect(goalSlug("Ship the landing page")).toBe("ship-the-landing-page");
    expect(goalSlug("  Café  ")).toBe("cafe");
    expect(goalSlug("!!!")).toBe("goal");
    expect(goalPath("ship-it")).toBe("/goals/ship-it");
  });

  it("disambiguates colliding slugs deterministically in list order", () => {
    const slugs = goalSlugMap([
      { id: "a", name: "Work" },
      { id: "b", name: "Work!" },
      { id: "c", name: "Fitness" },
    ]);
    expect(slugs.get("a")).toBe("work");
    expect(slugs.get("b")).toBe("work-2");
    expect(slugs.get("c")).toBe("fitness");
  });
});

describe("weighted draw", () => {
  it("returns -1 for an empty list", () => {
    expect(weightedPickIndex([], () => 0)).toBe(-1);
  });

  it("behaves like a uniform draw when every weight is the baseline", () => {
    const weights = [1, 1, 1, 1];
    expect(weightedPickIndex(weights, () => 0)).toBe(0);
    expect(weightedPickIndex(weights, () => 0.24)).toBe(0);
    expect(weightedPickIndex(weights, () => 0.25)).toBe(1);
    expect(weightedPickIndex(weights, () => 0.99)).toBe(3);
  });

  it("clamps a random source that returns 1", () => {
    expect(weightedPickIndex([1, 1, 1], () => 1)).toBe(2);
  });

  it("gives a heavier candidate a proportionally wider interval", () => {
    // 3:1 → the heavy candidate owns [0, 0.75) and the light one [0.75, 1).
    const weights = [3, 1];
    expect(weightedPickIndex(weights, () => 0)).toBe(0);
    expect(weightedPickIndex(weights, () => 0.74)).toBe(0);
    expect(weightedPickIndex(weights, () => 0.75)).toBe(1);
    expect(weightedPickIndex(weights, () => 0.99)).toBe(1);
  });

  it("stays uniform when no weight is usable", () => {
    expect(weightedPickIndex([0, 0, 0], () => 0.1)).toBe(0);
    expect(weightedPickIndex([0, 0, 0], () => 0.5)).toBe(1);
    expect(weightedPickIndex([-2, Number.NaN], () => 0.9)).toBe(1);
  });

  it("ignores a zero weight when others exist", () => {
    // 1:0:1 → the middle candidate never lands.
    const drawn = new Set(
      Array.from({ length: 100 }, (_, index) =>
        weightedPickIndex([1, 0, 1], () => index / 100),
      ),
    );
    expect([...drawn].sort()).toEqual([0, 2]);
  });
});
