"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Pin, Plus, Search, SquarePen, Tag, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useAppData, useSearch } from "@/components/app-data";
import { NoteColorPicker } from "@/components/notes/note-color-picker";
import {
  NoteEditorDialog,
  type NoteDraftValues,
} from "@/components/notes/note-editor-dialog";
import { NoteLabelInput } from "@/components/notes/note-label-input";
import { NoteContent, RichTextEditor } from "@/components/notes/rich-text-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NOTE_TITLE_MAX_LENGTH } from "@/lib/constants";
import { formatTimestamp } from "@/lib/dates";
import {
  isEmptyNoteContent,
  NOTE_CARD_PREVIEW_CHARS,
  NOTE_CARD_PREVIEW_LINES,
} from "@/lib/note-format";
import {
  collectNoteLabels,
  DEFAULT_NOTE_COLOR,
  filterNotes,
  filterNotesByLabel,
  noteColorCard,
  noteHeading,
  sortNotes,
} from "@/lib/notes";
import { cn } from "@/lib/utils";
import type { NoteColor, NoteDTO } from "@/types/kairos";
import {
  createNoteAction,
  deleteNoteAction,
  reorderNotesAction,
  updateNoteAction,
} from "@/server/actions/notes";

/**
 * The Notes view: a Google-Keep-style board of sticky notes.
 *
 * A composer at the top creates a note; notes render in a masonry grid with
 * pinned notes first. The top bar's filter box narrows notes by title and text.
 */
export function NotesView({ initialNotes }: { initialNotes: NoteDTO[] }) {
  const { settings } = useAppData();
  const { query, setQuery, clear: clearFilter } = useSearch();
  const router = useRouter();

  const [notes, setNotes] = useState<NoteDTO[]>(initialNotes);
  // Server data wins after a refresh (e.g. another tab, or the first render).
  useEffect(() => {
    setNotes(initialNotes);
  }, [initialNotes]);

  const [composerOpen, setComposerOpen] = useState(false);
  const [composerKey, setComposerKey] = useState(0);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [draftColor, setDraftColor] = useState<NoteColor>(DEFAULT_NOTE_COLOR);
  const [draftLabels, setDraftLabels] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<NoteDTO | null>(null);
  const [labelFilter, setLabelFilter] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const labelCounts = useMemo(() => collectNoteLabels(notes), [notes]);
  // If the selected label disappears from every note, fall back to "all".
  const activeLabel = useMemo(() => {
    if (!labelFilter) return null;
    return (
      labelCounts.find(
        (entry) => entry.label.toLowerCase() === labelFilter.toLowerCase(),
      )?.label ?? null
    );
  }, [labelFilter, labelCounts]);
  const allLabels = useMemo(
    () => labelCounts.map((entry) => entry.label),
    [labelCounts],
  );

  const visible = useMemo(
    () => sortNotes(filterNotesByLabel(filterNotes(notes, query), activeLabel)),
    [notes, query, activeLabel],
  );

  const filtering = query.trim().length > 0 || activeLabel !== null;
  // Dragging a filtered subset would rewrite positions for notes off screen.
  const dragDisabled = filtering;
  const canCreate =
    draftTitle.trim().length > 0 || !isEmptyNoteContent(draftContent);

  const emptyTitle = query.trim()
    ? activeLabel
      ? `No notes match “${query.trim()}” with label “${activeLabel}”`
      : `No notes match “${query.trim()}”`
    : activeLabel
      ? `No notes with the label “${activeLabel}”`
      : "No notes yet";
  const emptyDescription = filtering
    ? "The filter looks at note titles, text and labels. Clear it to see every note."
    : "Capture a thought above — notes stay private to your workspace.";

  function resetComposer() {
    setDraftTitle("");
    setDraftContent("");
    setDraftColor(DEFAULT_NOTE_COLOR);
    setDraftLabels([]);
    setComposerKey((key) => key + 1);
    setComposerOpen(false);
  }

  function clearAllFilters() {
    clearFilter();
    setLabelFilter(null);
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCreate || saving) return;
    const title = draftTitle.trim();
    setSaving(true);
    const result = await createNoteAction({
      title: title.length > 0 ? title : null,
      content: draftContent,
      color: draftColor,
      labels: draftLabels,
    });
    setSaving(false);
    if (!result.ok) {
      toast.error("Couldn't save the note", { description: result.error });
      return;
    }
    if (result.data) {
      const created = result.data;
      setNotes((current) => [created, ...current]);
    }
    resetComposer();
    router.refresh();
  }

  async function handleTogglePin(note: NoteDTO) {
    const pinned = !note.pinned;
    // Optimistic: move it at once, roll back if the server refuses.
    setNotes((current) =>
      current.map((item) => (item.id === note.id ? { ...item, pinned } : item)),
    );
    const result = await updateNoteAction({ id: note.id, pinned });
    if (!result.ok) {
      setNotes((current) =>
        current.map((item) =>
          item.id === note.id ? { ...item, pinned: note.pinned } : item,
        ),
      );
      toast.error("Couldn't update the note", { description: result.error });
      return;
    }
    if (result.data) {
      const updated = result.data;
      setNotes((current) =>
        current.map((item) => (item.id === note.id ? updated : item)),
      );
    }
    router.refresh();
  }

  async function handleSaveNote(id: string, values: NoteDraftValues): Promise<boolean> {
    const result = await updateNoteAction({ id, ...values });
    if (!result.ok) {
      toast.error("Couldn't save the note", { description: result.error });
      return false;
    }
    if (result.data) {
      const updated = result.data;
      setNotes((current) =>
        current.map((item) => (item.id === id ? updated : item)),
      );
    }
    router.refresh();
    return true;
  }

  async function handleDeleteNote(id: string): Promise<boolean> {
    const result = await deleteNoteAction({ id });
    if (!result.ok) {
      toast.error("Couldn't delete the note", { description: result.error });
      return false;
    }
    setNotes((current) => current.filter((item) => item.id !== id));
    toast.success("Note deleted");
    router.refresh();
    return true;
  }

  function handleDragStart(event: DragStartEvent) {
    setDraggingId(String(event.active.id));
  }

  async function handleDragEnd(event: DragEndEvent) {
    setDraggingId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const ids = visible.map((note) => note.id);
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;

    const reordered = arrayMove(visible, oldIndex, newIndex);
    const moved = reordered[newIndex];
    if (!moved) return;

    // A note dropped across the pinned boundary joins the group it lands in.
    const otherPinned = visible.filter(
      (note) => note.pinned && note.id !== moved.id,
    ).length;
    const shouldPin = moved.pinned
      ? newIndex <= otherPinned
      : newIndex < otherPinned;
    const pinnedChange =
      moved.pinned !== shouldPin
        ? { id: moved.id, pinned: shouldPin }
        : undefined;

    const previous = notes;
    const next = reordered.map((note, index) => ({
      ...note,
      position: index,
      pinned: note.id === moved.id ? shouldPin : note.pinned,
    }));
    setNotes(next);

    const result = await reorderNotesAction({
      orderedIds: next.map((note) => note.id),
      pinned: pinnedChange,
    });
    if (!result.ok) {
      setNotes(previous);
      toast.error("Couldn't reorder the notes", { description: result.error });
      return;
    }
    if (result.data) setNotes(result.data);
    router.refresh();
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col gap-4 px-4 py-5 sm:px-6">
      <header className="flex items-baseline justify-between gap-3">
        <h1 className="truncate text-base font-semibold tracking-tight">Notes</h1>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {filtering
            ? `${visible.length} of ${notes.length} note${notes.length === 1 ? "" : "s"}`
            : `${notes.length} note${notes.length === 1 ? "" : "s"}`}
        </span>
      </header>

      {/* Composer: a collapsed bar that expands into a Keep-style note editor. */}
      <form
        onSubmit={handleCreate}
        className={cn(
          "rounded-lg border shadow-sm transition-colors",
          composerOpen ? noteColorCard(draftColor) : "border-border bg-card",
        )}
      >
        {composerOpen ? (
          <div className="flex flex-col gap-2 p-3">
            <Input
              autoFocus
              value={draftTitle}
              maxLength={NOTE_TITLE_MAX_LENGTH}
              aria-label="New note title"
              placeholder="Title"
              onChange={(event) => setDraftTitle(event.target.value)}
              className="h-9 border-0 bg-transparent px-0 text-sm font-medium shadow-none focus-visible:ring-0"
            />
            <RichTextEditor
              key={`composer-${composerKey}`}
              initialHtml=""
              onChange={setDraftContent}
              ariaLabel="New note text"
              placeholder="Take a note…"
              minHeightClass="min-h-24"
              footerStart={
                <NoteColorPicker value={draftColor} onChange={setDraftColor} />
              }
              footerEnd={
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={resetComposer}
                    disabled={saving}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={saving || !canCreate}>
                    <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {saving ? "Saving…" : "Save note"}
                  </Button>
                </>
              }
            />
            <NoteLabelInput
              labels={draftLabels}
              onChange={setDraftLabels}
              suggestions={allLabels}
              ariaLabel="Label for new note"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="flex w-full items-center gap-2 px-3 py-3 text-left text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <SquarePen className="h-4 w-4 shrink-0" aria-hidden="true" />
            Take a note…
          </button>
        )}
      </form>

      {/* Search lives on this page: the top bar's filter box is for task views
          only, and notes are not tasks. */}
      <div className="relative w-full max-w-sm">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") clearFilter();
          }}
          placeholder="Search notes…"
          aria-label="Search notes"
          className="h-8 pl-8 pr-8 text-sm"
        />
        {query ? (
          <button
            type="button"
            onClick={clearFilter}
            aria-label="Clear search"
            className="absolute right-1.5 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="h-3 w-3" />
          </button>
        ) : null}
      </div>

      {/* Label filter: labels belong to notes only and never touch task views. */}
      {labelCounts.length > 0 ? (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter notes by label"
        >
          <Tag className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <button
            type="button"
            aria-pressed={activeLabel === null}
            onClick={() => setLabelFilter(null)}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs transition-colors",
              activeLabel === null
                ? "border-primary/40 bg-primary/10 font-medium text-foreground"
                : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            All notes
          </button>
          {labelCounts.map(({ label, count }) => {
            const active = activeLabel?.toLowerCase() === label.toLowerCase();
            return (
              <button
                key={label}
                type="button"
                aria-pressed={active}
                onClick={() => setLabelFilter(active ? null : label)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors",
                  active
                    ? "border-primary/40 bg-primary/10 font-medium text-foreground"
                    : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                {label}
                <span className="tabular-nums opacity-60">{count}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {visible.length === 0 ? (
        <div className="mt-2 flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-12 text-center">
          <SquarePen className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium">{emptyTitle}</p>
          <p className="max-w-sm text-xs text-muted-foreground">{emptyDescription}</p>
          {filtering ? (
            <Button variant="outline" size="sm" onClick={clearAllFilters}>
              <X className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={(event) => void handleDragEnd(event)}
          onDragCancel={() => setDraggingId(null)}
        >
          <SortableContext
            items={visible.map((note) => note.id)}
            strategy={rectSortingStrategy}
          >
            {/* CSS multi-column masonry: the column count (and so the card width)
                comes from the screen size, while each card's height follows its
                content up to the preview budget below. */}
            <div className="columns-1 gap-3 sm:columns-2 lg:columns-3 xl:columns-4">
              {visible.map((note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  timeZone={settings.timezone}
                  dragDisabled={dragDisabled}
                  dragging={draggingId === note.id}
                  activeLabel={activeLabel}
                  onOpen={() => setEditing(note)}
                  onTogglePin={() => void handleTogglePin(note)}
                  onFilterLabel={(label) => setLabelFilter(label)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <NoteEditorDialog
        note={editing}
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        timeZone={settings.timezone}
        availableLabels={allLabels}
        onSave={handleSaveNote}
        onDelete={handleDeleteNote}
      />
    </div>
  );
}

function NoteCard({
  note,
  timeZone,
  dragDisabled,
  dragging,
  activeLabel,
  onOpen,
  onTogglePin,
  onFilterLabel,
}: {
  note: NoteDTO;
  timeZone: string;
  dragDisabled: boolean;
  dragging: boolean;
  activeLabel: string | null;
  onOpen: () => void;
  onTogglePin: () => void;
  onFilterLabel: (label: string | null) => void;
}) {
  const heading = noteHeading(note);
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: note.id, disabled: dragDisabled });

  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "group/note relative mb-3 break-inside-avoid rounded-lg border p-3 shadow-sm transition-shadow hover:shadow-md",
        noteColorCard(note.color),
        (dragging || isDragging) && "z-10 opacity-60 shadow-lg",
      )}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen();
          }
        }}
        aria-label={`Edit note ${heading}`}
        className="flex w-full cursor-pointer flex-col gap-1.5 text-left"
      >
        {note.title ? <h2 className="text-sm font-semibold">{note.title}</h2> : null}
        {!isEmptyNoteContent(note.content) ? (
          <NoteContent
            content={note.content}
            maxChars={NOTE_CARD_PREVIEW_CHARS}
            maxLines={NOTE_CARD_PREVIEW_LINES}
            className="text-sm text-muted-foreground [&_b]:font-semibold [&_h1]:text-base [&_h1]:font-semibold [&_h1]:text-foreground [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-foreground [&_i]:italic [&_u]:underline"
          />
        ) : null}
      </div>

      {note.labels.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {note.labels.map((label) => {
            const active = activeLabel?.toLowerCase() === label.toLowerCase();
            return (
              <button
                key={label}
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onFilterLabel(active ? null : label);
                }}
                aria-pressed={active}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[11px] transition-colors",
                  active
                    ? "border-primary/40 bg-primary/10 font-medium text-foreground"
                    : "border-black/10 bg-background/50 text-muted-foreground hover:bg-background dark:border-white/15",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">
          {formatTimestamp(note.updatedAt, timeZone, {
            month: "short",
            day: "numeric",
          })}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            ref={setActivatorNodeRef}
            disabled={dragDisabled}
            aria-label={`Reorder note ${heading}`}
            title={dragDisabled ? "Clear filters to drag notes" : "Drag to reorder"}
            className={cn(
              "grid h-6 w-6 place-items-center rounded text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10",
              "cursor-grab active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30",
              !dragDisabled && "touch-none",
            )}
            {...(dragDisabled ? {} : attributes)}
            {...(dragDisabled ? {} : listeners)}
          >
            <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onTogglePin();
            }}
            aria-label={note.pinned ? `Unpin ${heading}` : `Pin ${heading}`}
            aria-pressed={note.pinned}
            title={note.pinned ? "Unpin note" : "Pin note"}
            className={cn(
              "grid h-6 w-6 place-items-center rounded text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10",
              note.pinned
                ? "text-primary"
                : "opacity-0 focus-visible:opacity-100 group-hover/note:opacity-100",
            )}
          >
            <Pin className={cn("h-3.5 w-3.5", note.pinned && "fill-current")} />
          </button>
        </div>
      </div>
    </article>
  );
}
