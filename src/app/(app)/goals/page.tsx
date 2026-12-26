import type { Metadata } from "next";

import { GoalsView } from "@/components/goals/goals-view";
import { viewMetadata } from "@/lib/site";
import { getRequestContext } from "@/server/context";
import { listGoals } from "@/server/services/goals";

export const metadata: Metadata = viewMetadata({
  title: "Goals",
  description:
    "What your tasks are for: group work under a goal, then weight each goal on the Magic Task page so the work that matters most comes up more often.",
  path: "/goals",
});

/**
 * The goals page: the goals themselves and how much work each holds.
 *
 * Weights are edited on the Magic Task page, next to the draw they affect; this
 * page only creates, renames, colours and deletes goals.
 *
 * `listGoals` is memoised per request and already read by the app layout, so
 * this render reuses the same read as the sidebar.
 */
export default async function GoalsPage() {
  const ctx = await getRequestContext();
  const goals = await listGoals(ctx.userId);

  return <GoalsView goals={goals} />;
}
