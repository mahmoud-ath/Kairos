"use client";

import { Pin, PinOff, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import { NoteColorPicker } from "@/components/notes/note-color-picker";
import { NoteLabelInput } from "@/components/notes/note-label-input";
import { RichTextEditor } from "@/components/notes/rich-text-editor";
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
import { NOTE_TITLE_MAX_LENGTH } from "@/lib/constants";
import { formatTimestamp } from "@/lib/dates";
import { isEmptyNoteContent, noteEditorHtml } from "@/lib/note-format";
import { noteColorCard } from "@/lib/notes";
import { cn } from "@/lib/utils";
import type { NoteColor, NoteDTO } from "@/types/kairos";

export type NoteDraftValues = {
  title: string | null;
  content: string;
  color: NoteColor;
  pinned: boolean;
  labels: string[];
};

/**
 * Edit one note: title, text, colour, pin state and delete — all in a dialog.
 * Saving is explicit (the Save button); the parent owns the Server Action so
 * the dialog only reports whether it succeeded.
 */
export function NoteEditorDialog({
  note,
  open,
  onOpenChange,
  timeZone,
  availableLabels,
  onSave,
  onDelete,
}: {
  note: NoteDTO | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  timeZone: string;
  /** Every label already in use on the board, offered as suggestions. */
  availableLabels: readonly string[];
  onSave: (id: string, values: NoteDraftValues) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [color, setColor] = useState<NoteColor>("default");
  const [pinned, setPinned] = useState(false);
  const [labels, setLabels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Re-seed the form whenever a different note is opened.
  useEffect(() => {
    setTitle(note?.title ?? "");
    setContent(noteEditorHtml(note?.content ?? ""));
    setColor(note?.color ?? "default");
    setPinned(note?.pinned ?? false);
    setLabels(note?.labels ?? []);
    setBusy(false);
  }, [
    note?.id,
    note?.title,
    note?.content,
    note?.color,
    note?.pinned,
    note?.labels,
    open,
  ]);

  const canSave =
    Boolean(note) && (title.trim().length > 0 || !isEmptyNoteContent(content));

  async function handleSave() {
    if (!note || !canSave || busy) return;
    setBusy(true);
    const trimmedTitle = title.trim();
    const ok = await onSave(note.id, {
      title: trimmedTitle.length > 0 ? trimmedTitle : null,
      content,
      color,
      pinned,
      labels,
    });
    setBusy(false);
    if (ok) onOpenChange(false);
  }

  async function handleDelete() {
    if (!note || busy) return;
    setBusy(true);
    const ok = await onDelete(note.id);
    setBusy(false);
    if (ok) onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn("max-h-[90vh] overflow-y-auto sm:max-w-lg", noteColorCard(color))}
      >
        <DialogHeader>
          <DialogTitle className="text-sm font-medium text-muted-foreground">
            Edit note
          </DialogTitle>
          <DialogDescription className="sr-only">
            Change this note’s title, text, formatting, labels, colour and pin state, or
            delete it.
          </DialogDescription>
        </DialogHeader>

        <Input
          value={title}
          maxLength={NOTE_TITLE_MAX_LENGTH}
          aria-label="Note title"
          placeholder="Title"
          onChange={(event) => setTitle(event.target.value)}
          className="h-9 border-0 bg-transparent px-0 text-base font-semibold shadow-none focus-visible:ring-0"
        />

        <RichTextEditor
          key={note?.id ?? "none"}
          initialHtml={noteEditorHtml(note?.content ?? "")}
          onChange={setContent}
          ariaLabel="Note text"
          placeholder="Take a note…"
          minHeightClass="min-h-48 max-h-[45vh] overflow-y-auto"
          footerStart={<NoteColorPicker value={color} onChange={setColor} />}
          footerEnd={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={pinned}
              onClick={() => setPinned((value) => !value)}
            >
              {pinned ? (
                <PinOff className="mr-1.5 h-3.5 w-3.5" />
              ) : (
                <Pin className="mr-1.5 h-3.5 w-3.5" />
              )}
              {pinned ? "Unpin" : "Pin"}
            </Button>
          }
        />

        <NoteLabelInput
          labels={labels}
          onChange={setLabels}
          suggestions={availableLabels}
          ariaLabel="Add label"
        />

        {note ? (
          <p className="text-xs text-muted-foreground">
            Edited {formatTimestamp(note.updatedAt, timeZone)}
          </p>
        ) : null}

        <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={() => void handleDelete()}
            disabled={busy}
          >
            <Trash2 className="mr-1.5 h-4 w-4" />
            Delete
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSave()} disabled={busy || !canSave}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
