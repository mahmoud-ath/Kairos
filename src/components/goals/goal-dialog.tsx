"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

import { ColorPicker } from "@/components/taxonomy/color-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NAME_MAX_LENGTH } from "@/lib/constants";
import { GOAL_COLORS, GOAL_DESCRIPTION_MAX_LENGTH, goalPath } from "@/lib/goals";
import type { GoalDTO } from "@/types/kairos";
import { createGoalAction, updateGoalAction } from "@/server/actions/goals";

/**
 * Create or edit a goal: its name and colour.
 *
 * The weight that biases Magic Task is deliberately not here — it lives on the
 * Magic Task page, next to the draw it affects (see `magic-view.tsx`).
 */
export function GoalDialog({
  open,
  onOpenChange,
  goal,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal?: GoalDTO;
  onSaved?: () => void;
}) {
  const isEdit = Boolean(goal);
  const router = useRouter();
  const pathname = usePathname();
  const [name, setName] = useState(goal?.name ?? "");
  const [description, setDescription] = useState(goal?.description ?? "");
  const [color, setColor] = useState(goal?.color ?? GOAL_COLORS[0]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(goal?.name ?? "");
    setDescription(goal?.description ?? "");
    setColor(goal?.color ?? GOAL_COLORS[0]);
    setError(null);
  }, [open, goal]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    const result = isEdit
      ? await updateGoalAction({ id: goal!.id, name, description, color })
      : await createGoalAction({ name, description, color });

    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success(isEdit ? "Goal updated" : "Goal created");
    onOpenChange(false);

    // A rename can change the readable URL. If the reader is on this goal's
    // page, follow the new slug rather than leaving them on a dead address.
    const updated = result.data;
    const viewingThisGoal =
      isEdit &&
      goal &&
      updated?.slug &&
      updated.slug !== goal.slug &&
      (pathname === goalPath(goal.slug) || pathname === `/goals/${goal.id}`);
    if (viewingThisGoal && updated?.slug) {
      router.replace(goalPath(updated.slug));
    } else {
      router.refresh();
    }
    onSaved?.();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit goal" : "New goal"}</DialogTitle>
            <DialogDescription>
              A goal is what your tasks are for. Its weight — how often Magic Task draws
              from it — is set on the Magic Task page.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor="goal-name">Name</Label>
            <Input
              id="goal-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={NAME_MAX_LENGTH}
              autoFocus
              required
              placeholder="Ship the new landing page"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="goal-description">
              Why <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id="goal-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={GOAL_DESCRIPTION_MAX_LENGTH}
              rows={2}
              placeholder="What does finishing this give you?"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Color</Label>
            <div className="flex items-center gap-3">
              <ColorPicker value={color} onChange={setColor} />
              <span
                aria-hidden="true"
                className="h-4 w-4 shrink-0 rounded-full"
                style={{ backgroundColor: color }}
              />
            </div>
          </div>

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving || name.trim().length === 0}>
              {saving ? "Saving…" : isEdit ? "Save changes" : "Create goal"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
