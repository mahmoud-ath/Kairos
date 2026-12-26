import { goalCompletedTaskCount, goalProgressPercent } from "@/lib/goals";
import { cn } from "@/lib/utils";
import type { GoalDTO } from "@/types/kairos";

/**
 * Thin progress bar with completed/total counts and percentage.
 *
 * Shared by the goal cards on `/goals` and the goal detail page, so the two
 * views can never disagree about how far along a goal is.
 */
export function GoalProgressBar({
  goal,
  className,
}: {
  goal: GoalDTO;
  className?: string;
}) {
  const completed = goalCompletedTaskCount(goal);
  const percent = goalProgressPercent(goal);
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">
          <span className="font-medium text-foreground">{completed}</span> /{" "}
          <span className="tabular-nums">{goal.taskCount}</span> done
        </span>
        <span className="font-medium tabular-nums text-foreground">{percent}%</span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={`${goal.name} progress`}
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${percent}%`, backgroundColor: goal.color }}
        />
      </div>
    </div>
  );
}
