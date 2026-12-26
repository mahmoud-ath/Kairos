import "server-only";

import { cache } from "react";

import { clampGoalWeight, GOAL_COLORS, goalSlug, goalSlugMap } from "@/lib/goals";
import type { RequestContext } from "@/server/context";
import type { GoalCandidateDTO, GoalDetailDTO, GoalDTO } from "@/types/kairos";
import { scopedPrisma, type Prisma } from "@/server/db";
import { ServiceError } from "@/server/errors";
import { listHabits } from "@/server/services/habits";
import { listTasks, setTaskStatus } from "@/server/services/tasks";

/**
 * Goals — what a set of tasks is for.
 *
 * Every function takes the owner's id and works through a client that cannot see
 * anybody else's rows (see `scopedPrisma`). Deleting a goal never deletes tasks:
 * `onDelete: SetNull` leaves them without a goal, which is the baseline weight
 * in the Magic Task draw.
 */

/** Display order: the Goals page, and the order colours are assigned in. */
const GOAL_ORDER: Prisma.GoalOrderByWithRelationInput[] = [
  { position: "asc" },
  { name: "asc" },
];

type GoalRow = {
  id: string;
  name: string;
  color: string;
  description: string | null;
  archived: boolean;
  weight: number;
  position: number;
  createdAt: Date;
};

function serializeGoal(
  goal: GoalRow,
  slug: string,
  openTaskCount: number,
  taskCount: number,
): GoalDTO {
  return {
    id: goal.id,
    name: goal.name,
    slug,
    color: goal.color,
    description: goal.description,
    archived: goal.archived,
    weight: clampGoalWeight(goal.weight),
    position: goal.position,
    openTaskCount,
    taskCount,
    createdAt: goal.createdAt.toISOString(),
  };
}

/** Goals in display order, with the task counts each holds. */
export const listGoals = cache(async (userId: string): Promise<GoalDTO[]> => {
  const prisma = scopedPrisma(userId);
  const [goals, counts] = await Promise.all([
    prisma.goal.findMany({ orderBy: GOAL_ORDER }),
    prisma.task.groupBy({
      by: ["goalId", "status"],
      // Only top-level ordinary tasks: subtasks inherit their parent's goal, and
      // habit instances belong to Today rather than to a goal.
      where: { parentId: null, habitId: null, goalId: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const total = new Map<string, number>();
  const open = new Map<string, number>();
  for (const row of counts) {
    if (!row.goalId) continue;
    total.set(row.goalId, (total.get(row.goalId) ?? 0) + row._count._all);
    if (row.status === "TODO") {
      open.set(row.goalId, (open.get(row.goalId) ?? 0) + row._count._all);
    }
  }

  const slugs = goalSlugMap(goals);
  return goals.map((goal) =>
    serializeGoal(
      goal,
      slugs.get(goal.id) ?? goalSlug(goal.name),
      open.get(goal.id) ?? 0,
      total.get(goal.id) ?? 0,
    ),
  );
});

/** The unique slug of one goal, for the DTOs a mutation returns. */
export async function goalSlugFor(userId: string, id: string): Promise<string> {
  const prisma = scopedPrisma(userId);
  const goals = await prisma.goal.findMany({
    select: { id: true, name: true },
    orderBy: GOAL_ORDER,
  });
  const slugs = goalSlugMap(goals);
  const match = goals.find((goal) => goal.id === id);
  return slugs.get(id) ?? (match ? goalSlug(match.name) : goalSlug(id));
}

/** One goal with the slug its detail page lives at. */
export type ResolvedGoal = {
  goal: GoalRow;
  slug: string;
};

/**
 * Look up a goal from a URL segment.
 *
 * Both forms work: the readable slug (`/goals/test2`) and the legacy id
 * (`/goals/cmy29…`), so links shared before slugs existed keep resolving. The
 * canonical slug comes back either way.
 */
export async function resolveGoal(
  userId: string,
  segment: string,
): Promise<ResolvedGoal | null> {
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment).trim();
  } catch {
    return null; // malformed escape in the URL
  }
  if (!decoded) return null;

  const prisma = scopedPrisma(userId);
  const rows = await prisma.goal.findMany({ orderBy: GOAL_ORDER });
  const slugs = goalSlugMap(rows);

  const byId = rows.find((row) => row.id === decoded);
  if (byId) {
    return { goal: byId, slug: slugs.get(byId.id) ?? goalSlug(byId.name) };
  }

  const wanted = decoded.toLowerCase();
  const bySlug = rows.find((row) => slugs.get(row.id) === wanted);
  if (!bySlug) return null;
  return { goal: bySlug, slug: slugs.get(bySlug.id) ?? wanted };
}

/**
 * Everything the goal detail drawer needs: the goal with its counts, its linked
 * tasks, every habit (so linking/unlinking is one list), and the open tasks that
 * are still available to attach.
 */
export async function getGoalDetail(
  ctx: RequestContext,
  id: string,
): Promise<GoalDetailDTO> {
  const [goals, tasks, habits] = await Promise.all([
    listGoals(ctx.userId),
    listTasks(ctx.userId),
    listHabits(ctx),
  ]);
  const goal = goals.find((item) => item.id === id);
  if (!goal) throw new ServiceError("Goal not found.");

  const linked = tasks.filter((task) => task.goalId === id);
  const candidates: GoalCandidateDTO[] = tasks
    .filter((task) => task.goalId !== id && task.status === "TODO")
    .map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
      categoryId: task.categoryId,
      goalId: task.goalId,
      scheduledDate: task.scheduledDate,
    }));

  return { goal, tasks: linked, habits, candidates };
}

export async function getGoal(userId: string, id: string) {
  const prisma = scopedPrisma(userId);
  return prisma.goal.findUnique({ where: { id } });
}

/** Create a goal, appending it to the end of the list. */
export async function createGoal(
  userId: string,
  values: { name: string; color?: string; description?: string | null; weight?: number },
) {
  const prisma = scopedPrisma(userId);
  const last = await prisma.goal.findFirst({ orderBy: { position: "desc" } });
  const position = last ? last.position + 1 : 0;
  const color = values.color ?? GOAL_COLORS[position % GOAL_COLORS.length];

  return prisma.goal.create({
    data: {
      userId,
      name: values.name,
      color,
      description: values.description ?? null,
      weight: clampGoalWeight(values.weight ?? undefined),
      position,
    },
  });
}

export async function updateGoal(
  userId: string,
  values: {
    id: string;
    name?: string;
    color?: string;
    description?: string | null;
    archived?: boolean;
    weight?: number;
    position?: number;
  },
) {
  const prisma = scopedPrisma(userId);
  const existing = await prisma.goal.findUnique({ where: { id: values.id } });
  if (!existing) throw new ServiceError("Goal not found.");

  const data: Prisma.GoalUncheckedUpdateInput = {};
  if (values.name !== undefined) data.name = values.name;
  if (values.color !== undefined) data.color = values.color;
  if (values.description !== undefined) data.description = values.description;
  if (values.archived !== undefined) data.archived = values.archived;
  if (values.weight !== undefined) data.weight = clampGoalWeight(values.weight);
  if (values.position !== undefined) data.position = values.position;

  return prisma.goal.update({ where: { id: values.id }, data });
}

/** Put a goal away (or bring it back) without touching its tasks or habits. */
export async function setGoalArchived(userId: string, id: string, archived: boolean) {
  const prisma = scopedPrisma(userId);
  const existing = await prisma.goal.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new ServiceError("Goal not found.");
  return prisma.goal.update({
    where: { id },
    data: { archived },
    select: { id: true, archived: true },
  });
}

/**
 * Mark a goal achieved by completing every open task attached to it.
 *
 * Completion is derived from the tasks (see `lib/goals.ts`), so the way to
 * finish a goal is to finish its work — through the normal status path, so
 * subtasks cascade and the event history records each completion.
 */
export async function completeGoal(userId: string, id: string): Promise<{ completed: number }> {
  const prisma = scopedPrisma(userId);
  const existing = await prisma.goal.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new ServiceError("Goal not found.");

  const open = await prisma.task.findMany({
    where: { goalId: id, parentId: null, habitId: null, status: "TODO" },
    select: { id: true },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });

  let completed = 0;
  for (const task of open) {
    const result = await setTaskStatus(userId, task.id, "DONE");
    if (result.changed) completed += 1;
  }
  return { completed };
}

/**
 * Delete a goal. Tasks are kept: `onDelete: SetNull` clears their `goalId`, so
 * they stay in the workspace and return to the baseline weight in Magic Task.
 */
export async function deleteGoal(userId: string, id: string) {
  const prisma = scopedPrisma(userId);
  const existing = await prisma.goal.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new ServiceError("Goal not found.");
  const affected = await prisma.task.count({ where: { goalId: id } });
  await prisma.goal.delete({ where: { id } });
  return { clearedTasks: affected };
}
