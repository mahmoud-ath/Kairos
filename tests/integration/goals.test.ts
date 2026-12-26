import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildRequestContext } from "@/lib/request-context";
import { scopedPrisma } from "@/server/db";
import {
  completeGoal,
  createGoal,
  deleteGoal,
  listGoals,
  resolveGoal,
  setGoalArchived,
  updateGoal,
} from "@/server/services/goals";
import { createHabit, listHabits, updateHabit } from "@/server/services/habits";
import { getSettingsRecord } from "@/server/services/settings";
import { createTask, listTasks } from "@/server/services/tasks";
import { updateTask } from "@/server/services/tasks/edit";

/**
 * Goals are tenant-scoped like every other row, and the task link is what makes
 * the Magic Task weighting work — so the isolation and the link are what this
 * suite pins.
 *
 * Both tenants use random ids, so this can run against any database and cleans
 * up after itself.
 */
const alice = `test-goal-alice-${randomUUID()}`;
const bob = `test-goal-bob-${randomUUID()}`;

async function wipe(userId: string) {
  const db = scopedPrisma(userId);
  await db.taskEvent.deleteMany();
  await db.task.deleteMany();
  await db.habit.deleteMany();
  await db.goal.deleteMany();
  await db.category.deleteMany();
  await db.settings.deleteMany();
}

beforeAll(async () => {
  await wipe(alice);
  await wipe(bob);
});

afterAll(async () => {
  await wipe(alice);
  await wipe(bob);
});

describe("goals", () => {
  it("creates a goal, clamps its weight and lists it with task counts", async () => {
    const goal = await createGoal(alice, { name: "Ship it", weight: 25 });
    expect(goal.weight).toBe(10);

    const task = await createTask(alice, { title: "Write the post", goalId: goal.id });
    expect(task.goalId).toBe(goal.id);

    const goals = await listGoals(alice);
    const listed = goals.find((item) => item.id === goal.id);
    expect(listed).toMatchObject({ name: "Ship it", weight: 10, taskCount: 1, openTaskCount: 1 });
  });

  it("resolves a goal by readable slug and by legacy id", async () => {
    const goal = await createGoal(alice, { name: "Readable URL" });

    const bySlug = await resolveGoal(alice, "readable-url");
    expect(bySlug?.goal.id).toBe(goal.id);
    expect(bySlug?.slug).toBe("readable-url");

    const byId = await resolveGoal(alice, goal.id);
    expect(byId?.goal.id).toBe(goal.id);
    expect(byId?.slug).toBe("readable-url");

    expect(await resolveGoal(bob, "readable-url")).toBeNull();
  });

  it("keeps goals inside their own account", async () => {
    const aliceGoal = await createGoal(alice, { name: "Only mine" });

    expect((await listGoals(bob)).map((goal) => goal.id)).not.toContain(aliceGoal.id);
    expect(await scopedPrisma(bob).goal.findUnique({ where: { id: aliceGoal.id } })).toBeNull();
    await expect(deleteGoal(bob, aliceGoal.id)).rejects.toThrow();
  });

  it("lets a subtask inherit its parent's goal", async () => {
    const goal = await createGoal(alice, { name: "Family" });
    const parent = await createTask(alice, { title: "Plan the trip", goalId: goal.id });
    const child = await createTask(alice, {
      title: "Book flights",
      parentId: parent.id,
      goalId: "ignored",
    });
    expect(child.goalId).toBe(goal.id);
  });

  it("moves the goal to every subtask when the parent's goal changes", async () => {
    const first = await createGoal(alice, { name: "First" });
    const second = await createGoal(alice, { name: "Second" });
    const parent = await createTask(alice, { title: "Parent", goalId: first.id });
    const child = await createTask(alice, { title: "Child", parentId: parent.id });

    await updateTask(alice, { id: parent.id, goalId: second.id });

    const db = scopedPrisma(alice);
    const refreshedParent = await db.task.findUnique({ where: { id: parent.id } });
    const refreshedChild = await db.task.findUnique({ where: { id: child.id } });
    expect(refreshedParent?.goalId).toBe(second.id);
    expect(refreshedChild?.goalId).toBe(second.id);
  });

  it("stores a why note, archives a goal and completes its open tasks", async () => {
    const goal = await createGoal(alice, { name: "Detailed", description: "Why it matters" });
    expect(goal.description).toBe("Why it matters");

    const first = await createTask(alice, { title: "Step one", goalId: goal.id });
    await createTask(alice, { title: "Step two", goalId: goal.id });

    const completed = await completeGoal(alice, goal.id);
    expect(completed.completed).toBe(2);
    const afterComplete = (await listGoals(alice)).find((item) => item.id === goal.id);
    expect(afterComplete).toMatchObject({ taskCount: 2, openTaskCount: 0 });

    await setGoalArchived(alice, goal.id, true);
    const archived = (await listGoals(alice)).find((item) => item.id === goal.id);
    expect(archived?.archived).toBe(true);

    // Archiving leaves the work untouched.
    expect(await scopedPrisma(alice).task.findUnique({ where: { id: first.id } })).not.toBeNull();
  });

  it("links a habit to a goal and unlinks it again", async () => {
    const ctx = buildRequestContext({
      userId: alice,
      email: null,
      settings: await getSettingsRecord(alice),
    });
    const goal = await createGoal(alice, { name: "Habit goal" });
    const habit = await createHabit(ctx, { title: "Daily walk" });
    expect(habit.goalId).toBeNull();

    const linked = await updateHabit(ctx, { id: habit.id, goalId: goal.id });
    expect(linked.goalId).toBe(goal.id);
    expect((await listHabits(ctx)).find((item) => item.id === habit.id)?.goalId).toBe(goal.id);

    const unlinked = await updateHabit(ctx, { id: habit.id, goalId: null });
    expect(unlinked.goalId).toBeNull();
  });

  it("updates the weight and deletes a goal without touching its tasks", async () => {
    const goal = await createGoal(alice, { name: "Weighted", weight: 2 });
    const task = await createTask(alice, { title: "Keep me", goalId: goal.id });

    const updated = await updateGoal(alice, { id: goal.id, weight: 7 });
    expect(updated.weight).toBe(7);

    const result = await deleteGoal(alice, goal.id);
    expect(result.clearedTasks).toBe(1);

    const tasks = await listTasks(alice);
    const kept = tasks.find((item) => item.id === task.id);
    expect(kept).toBeDefined();
    expect(kept?.goalId).toBeNull();
  });
});
