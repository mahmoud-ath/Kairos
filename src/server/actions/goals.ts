"use server";

import { z } from "zod";

import {
  createGoalSchema,
  goalWeightSchema,
  idSchema,
  updateGoalSchema,
} from "@/lib/validation";
import type { ActionResult, GoalDetailDTO } from "@/types/kairos";
import { runAction } from "@/server/actions/helpers";
import { requireUserId } from "@/server/auth";
import { getRequestContext } from "@/server/context";
import {
  completeGoal,
  createGoal,
  deleteGoal,
  getGoalDetail,
  goalSlugFor,
  setGoalArchived,
  updateGoal,
} from "@/server/services/goals";

export async function createGoalAction(
  input: unknown,
): Promise<ActionResult<{ id: string; name: string; slug: string }>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const values = createGoalSchema.parse(input);
    const goal = await createGoal(userId, values);
    return { id: goal.id, name: goal.name, slug: await goalSlugFor(userId, goal.id) };
  });
}

export async function updateGoalAction(
  input: unknown,
): Promise<ActionResult<{ id: string; name: string; slug: string }>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const values = updateGoalSchema.parse(input);
    const goal = await updateGoal(userId, values);
    return { id: goal.id, name: goal.name, slug: await goalSlugFor(userId, goal.id) };
  });
}

/**
 * Set how strongly a goal pulls the Magic Task draw.
 *
 * The weight lives where it is used — the Magic Task page — so this is the one
 * write that page makes; the goal's name and colour stay on `/goals`.
 */
export async function updateGoalWeightAction(
  input: unknown,
): Promise<ActionResult<{ id: string; weight: number }>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const { id, weight } = z
      .object({ id: idSchema, weight: goalWeightSchema })
      .parse(input);
    const goal = await updateGoal(userId, { id, weight });
    return { id: goal.id, weight: goal.weight };
  });
}

/**
 * Everything the goal detail drawer shows. A read, so it does not revalidate
 * the app (and is memoised against the same request's task/goal lists).
 */
export async function getGoalDetailAction(
  input: unknown,
): Promise<ActionResult<GoalDetailDTO>> {
  return runAction(
    async () => {
      const ctx = await getRequestContext();
      const { id } = z.object({ id: idSchema }).parse(input);
      return getGoalDetail(ctx, id);
    },
    { revalidate: false },
  );
}

/** Put a goal away (or bring it back) without deleting its work. */
export async function archiveGoalAction(
  input: unknown,
): Promise<ActionResult<{ id: string; archived: boolean }>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const { id, archived } = z
      .object({ id: idSchema, archived: z.boolean() })
      .parse(input);
    return setGoalArchived(userId, id, archived);
  });
}

/** Finish a goal by completing every open task attached to it. */
export async function completeGoalAction(
  input: unknown,
): Promise<ActionResult<{ completed: number }>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const { id } = z.object({ id: idSchema }).parse(input);
    return completeGoal(userId, id);
  });
}

/** Deleting a goal keeps its tasks: they just lose their goal. */
export async function deleteGoalAction(
  input: unknown,
): Promise<ActionResult<{ clearedTasks: number }>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const { id } = z.object({ id: idSchema }).parse(input);
    return deleteGoal(userId, id);
  });
}
