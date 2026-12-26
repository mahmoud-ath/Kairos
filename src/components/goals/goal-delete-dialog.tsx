"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { GoalDTO } from "@/types/kairos";
import { deleteGoalAction } from "@/server/actions/goals";

/** Deleting a goal never deletes tasks: they simply lose their goal. */
export function GoalDeleteDialog({
  open,
  onOpenChange,
  goal,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal: GoalDTO;
}) {
  const [deleting, setDeleting] = useState(false);
  const router = useRouter();

  async function handleDelete() {
    setDeleting(true);
    const result = await deleteGoalAction({ id: goal.id });
    setDeleting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const cleared = result.data?.clearedTasks ?? 0;
    toast.success(
      cleared > 0
        ? `Goal deleted · ${cleared} task${cleared === 1 ? "" : "s"} kept without a goal`
        : "Goal deleted",
    );
    onOpenChange(false);
    router.refresh();
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{goal.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            Tasks in this goal are kept; they simply stop belonging to it and return to
            the baseline weight in Magic Task. Linked habits stay too, and are only
            unlinked. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              event.preventDefault();
              void handleDelete();
            }}
            disabled={deleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {deleting ? "Deleting…" : "Delete goal"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
