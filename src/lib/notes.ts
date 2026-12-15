/**
 * Notes — pure helpers shared by the Notes view, the server boundary and the
 * backup importer.
 *
 * Colours are a small fixed palette (like sticky notes). Every Tailwind class
 * is written out literally so the compiler can see it; an unknown value always
 * falls back to `default`, so a hand-edited backup cannot invent a class.
 */

import { NOTE_LABEL_LIMIT, NOTE_LABEL_MAX_LENGTH } from "@/lib/constants";
import { notePlainText } from "@/lib/note-format";
import type { NoteColor } from "@/types/kairos";

export type NoteColorSpec = {
  id: NoteColor;
  label: string;
  /** Classes for a note card (background + border). */
  card: string;
  /** Classes for the colour swatch in the picker. */
  swatch: string;
};

export const NOTE_COLORS: readonly NoteColorSpec[] = [
  {
    id: "default",
    label: "Default",
    card: "bg-card border-border",
    swatch: "bg-card border border-border",
  },
  {
    id: "yellow",
    label: "Yellow",
    card: "bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-900/70",
    swatch: "bg-amber-200 dark:bg-amber-700",
  },
  {
    id: "green",
    label: "Green",
    card: "bg-green-50 border-green-200 dark:bg-green-950/40 dark:border-green-900/70",
    swatch: "bg-green-200 dark:bg-green-700",
  },
  {
    id: "blue",
    label: "Blue",
    card: "bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:border-sky-900/70",
    swatch: "bg-sky-200 dark:bg-sky-700",
  },
  {
    id: "pink",
    label: "Pink",
    card: "bg-pink-50 border-pink-200 dark:bg-pink-950/40 dark:border-pink-900/70",
    swatch: "bg-pink-200 dark:bg-pink-700",
  },
  {
    id: "purple",
    label: "Purple",
    card: "bg-violet-50 border-violet-200 dark:bg-violet-950/40 dark:border-violet-900/70",
    swatch: "bg-violet-200 dark:bg-violet-700",
  },
  {
    id: "orange",
    label: "Orange",
    card: "bg-orange-50 border-orange-200 dark:bg-orange-950/40 dark:border-orange-900/70",
    swatch: "bg-orange-200 dark:bg-orange-700",
  },
  {
    id: "teal",
    label: "Teal",
    card: "bg-teal-50 border-teal-200 dark:bg-teal-950/40 dark:border-teal-900/70",
    swatch: "bg-teal-200 dark:bg-teal-700",
  },
];

export const NOTE_COLOR_IDS: readonly NoteColor[] = NOTE_COLORS.map((color) => color.id);

export const DEFAULT_NOTE_COLOR: NoteColor = "default";

/** True when the value names a colour in the palette. */
export function isNoteColor(value: unknown): value is NoteColor {
  return typeof value === "string" && (NOTE_COLOR_IDS as readonly string[]).includes(value);
}

/** The palette entry for a stored colour; unknown values fall back to default. */
export function noteColorSpec(color: string | null | undefined): NoteColorSpec {
  return NOTE_COLORS.find((entry) => entry.id === color) ?? NOTE_COLORS[0];
}

/** Card classes (background + border) for a note. */
export function noteColorCard(color: string | null | undefined): string {
  return noteColorSpec(color).card;
}

/** Swatch classes for a colour picker. */
export function noteColorSwatch(color: string | null | undefined): string {
  return noteColorSpec(color).swatch;
}

export type NoteLike = {
  id: string;
  title: string | null;
  content: string;
  pinned: boolean;
  /** Manual board order; smaller comes first. Optional so old call sites compile. */
  position?: number;
  /** Free-form labels for filtering notes only. */
  labels?: string[];
  updatedAt: string;
};

/**
 * Order notes the way the board shows them: pinned notes first, then the manual
 * position the user arranged by dragging, then the most recently changed one
 * (and finally the id, so the order is never ambiguous).
 */
export function sortNotes<T extends NoteLike>(notes: readonly T[]): T[] {
  return [...notes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const aPosition = a.position ?? 0;
    const bPosition = b.position ?? 0;
    if (aPosition !== bPosition) return aPosition - bPosition;
    const aTime = Date.parse(a.updatedAt);
    const bTime = Date.parse(b.updatedAt);
    if (aTime !== bTime) return bTime - aTime;
    return a.id < b.id ? -1 : 1;
  });
}

/** Notes whose title or visible text contains the filter text (case-insensitive). */
export function filterNotes<T extends NoteLike>(notes: readonly T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...notes];
  return notes.filter(
    (note) =>
      (note.title ?? "").toLowerCase().includes(needle) ||
      notePlainText(note.content).toLowerCase().includes(needle),
  );
}

/**
 * A readable label for a note when it has no title: its first visible line, cut
 * short. Used for card aria-labels and as the visible heading on untitled notes.
 */
export function noteHeading(
  note: Pick<NoteLike, "title" | "content">,
  maxLength = 60,
): string {
  const title = note.title?.trim();
  if (title) return title;
  const firstLine = notePlainText(note.content).split("\n")[0]?.trim() ?? "";
  if (!firstLine) return "Untitled note";
  return firstLine.length > maxLength ? `${firstLine.slice(0, maxLength - 1)}…` : firstLine;
}

/* -------------------------------------------------------------------------- */
/* Labels                                                                      */
/* -------------------------------------------------------------------------- */

/** Trim, collapse inner whitespace and cap a label's length. */
export function normalizeNoteLabel(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, NOTE_LABEL_MAX_LENGTH);
}

/** Split typed text on commas and return the labels it contains. */
export function parseNoteLabelInput(raw: string): string[] {
  return raw
    .split(",")
    .map(normalizeNoteLabel)
    .filter((label) => label.length > 0);
}

/**
 * Add labels to an existing list, deduplicating case-insensitively (the first
 * spelling wins, so typing `work` twice does not create a second chip) and
 * capping the list at the per-note limit.
 */
export function addNoteLabels(
  existing: readonly string[],
  incoming: readonly string[],
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const raw of [...existing, ...incoming]) {
    const label = normalizeNoteLabel(raw);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(label);
    if (result.length >= NOTE_LABEL_LIMIT) break;
  }

  return result;
}

/** Remove one label (case-insensitive). */
export function removeNoteLabel(labels: readonly string[], target: string): string[] {
  const key = normalizeNoteLabel(target).toLowerCase();
  return labels.filter((label) => label.toLowerCase() !== key);
}

/** True when a note carries a label (case-insensitive). */
export function hasNoteLabel(note: NoteLike, label: string): boolean {
  const key = label.trim().toLowerCase();
  if (!key) return true;
  return (note.labels ?? []).some((entry) => entry.toLowerCase() === key);
}

/** Restrict the board to one label. `null` means "all notes". */
export function filterNotesByLabel<T extends NoteLike>(
  notes: readonly T[],
  label: string | null,
): T[] {
  if (!label) return [...notes];
  return notes.filter((note) => hasNoteLabel(note, label));
}

/** Every label used on the board, with how many notes carry it. */
export function collectNoteLabels(
  notes: readonly NoteLike[],
): { label: string; count: number }[] {
  const byKey = new Map<string, { label: string; count: number }>();

  for (const note of notes) {
    const seenOnNote = new Set<string>();
    for (const raw of note.labels ?? []) {
      const label = normalizeNoteLabel(raw);
      if (!label) continue;
      const key = label.toLowerCase();
      if (seenOnNote.has(key)) continue;
      seenOnNote.add(key);
      const entry = byKey.get(key);
      if (entry) entry.count += 1;
      else byKey.set(key, { label, count: 1 });
    }
  }

  return [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label));
}
