import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { GoalDetailView } from "@/components/goals/goal-detail-view";
import { goalPath } from "@/lib/goals";
import { viewMetadata } from "@/lib/site";
import { getRequestContext } from "@/server/context";
import { getGoalDetail, resolveGoal } from "@/server/services/goals";

type GoalPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ add?: string }>;
};

export async function generateMetadata({ params }: GoalPageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const ctx = await getRequestContext();
    const resolved = await resolveGoal(ctx.userId, slug);
    if (!resolved) return { title: "Goal not found", robots: { index: false, follow: false } };
    return viewMetadata({
      title: resolved.goal.name,
      description:
        resolved.goal.description ??
        `The tasks, habits and notes that make up the “${resolved.goal.name}” goal in Kairos.`,
      // The readable address stays canonical even on a legacy id link.
      path: goalPath(resolved.slug),
    });
  } catch {
    return { title: "Goal not found", robots: { index: false, follow: false } };
  }
}

/**
 * One goal on its own page: its linked tasks (open and completed), its "why"
 * note, and the habits that contribute to it.
 *
 * Both `/goals/test2` and the legacy `/goals/<id>` resolve here.
 */
export default async function GoalPage({ params, searchParams }: GoalPageProps) {
  const { slug } = await params;
  const query = await searchParams;
  const ctx = await getRequestContext();

  const resolved = await resolveGoal(ctx.userId, slug);
  if (!resolved) notFound();

  let detail;
  try {
    detail = await getGoalDetail(ctx, resolved.goal.id);
  } catch {
    notFound();
  }

  return (
    <GoalDetailView
      initialDetail={detail}
      autoFocusCreate={query.add === "task"}
    />
  );
}
