"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resetAllDataAction } from "@/server/actions/settings";

/**
 * The destructive end of the Settings page.
 *
 * Split out of Backup & data so the one action that wipes the workspace sits on
 * its own, clearly bordered, at the very bottom of the page — away from the
 * everyday export/import buttons.
 */
export function DangerZonePanel({ taskCount }: { taskCount: number }) {
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPhrase, setResetPhrase] = useState("");
  const [resetting, setResetting] = useState(false);

  async function confirmReset() {
    setResetting(true);
    const result = await resetAllDataAction({ confirm: "RESET" });
    setResetting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setResetOpen(false);
    setResetPhrase("");
    toast.success("All data deleted");
  }

  return (
    <section
      id="danger"
      className="flex scroll-mt-20 flex-col gap-4 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-4"
    >
      <div>
        <h2 className="text-sm font-semibold text-destructive">Danger zone</h2>
        <p className="text-xs text-muted-foreground">
          Deletes all {taskCount} tasks, subtasks, habits, categories, notes and history, and
          returns the settings to their defaults. Export a backup first if you want to keep the
          history.
        </p>
      </div>

      <div>
        <Button
          variant="destructive"
          size="sm"
          className="h-8"
          onClick={() => setResetOpen(true)}
        >
          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
          Reset everything
        </Button>
      </div>

      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete everything?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes every task, subtask, category, label and event in your database and
              resets the settings. Type <span className="font-mono font-medium">RESET</span> to
              confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="reset-confirmation" className="sr-only">
              Type RESET to confirm
            </Label>
            <Input
              id="reset-confirmation"
              value={resetPhrase}
              onChange={(event) => setResetPhrase(event.target.value)}
              placeholder="RESET"
              autoComplete="off"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resetting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={resetPhrase !== "RESET" || resetting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                void confirmReset();
              }}
            >
              {resetting ? "Deleting…" : "Delete all data"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
