import type { Metadata } from "next";

import { MagicView } from "@/components/magic/magic-view";
import { goalWeightMap } from "@/lib/goals";
import { DEFAULT_MAGIC_FILTERS, magicCandidates, pickMagicCandidate } from "@/lib/magic";
import { viewMetadata } from "@/lib/site";
import { getRequestContext } from "@/server/context";
import { listGoals } from "@/server/services/goals";
import { listTasks } from "@/server/services/tasks";

export const metadata: Metadata = viewMetadata({
  title: "Magic Task",
  description:
    "Kairos draws one open task at random so you can start without deciding, narrowed by category or by whether you want a whole task or a subtask.",
  path: "/magic",
});

/**
 * One task, drawn at random from the open work.
 *
 * The first draw happens here rather than in the browser so the card is part of
 * the page that was painted — no placeholder, no hydration jump. Every later
 * draw is an interaction and belongs to the client view.
 */
export default async function MagicTaskPage() {
  const ctx = await getRequestContext();
  const [tasks, goals] = await Promise.all([listTasks(ctx.userId), listGoals(ctx.userId)]);

  // Goals weight the draw: a task in a goal of weight 3 is three times as
  // likely to be drawn as one with the baseline weight of 1.
  const initialPick = pickMagicCandidate(
    magicCandidates(tasks, DEFAULT_MAGIC_FILTERS, goalWeightMap(goals)),
  );

  return <MagicView tasks={tasks} initialPickId={initialPick?.id ?? null} />;
}
