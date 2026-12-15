import "server-only";

import { isEmptyNoteContent, sanitizeNoteHtml } from "@/lib/note-format";
import { addNoteLabels, isNoteColor, normalizeNoteLabel } from "@/lib/notes";
import type { CreateNoteValues, ReorderNotesValues, UpdateNoteValues } from "@/lib/validation";
import { scopedPrisma, type Prisma } from "@/server/db";
import { ServiceError } from "@/server/errors";
import { serializeNote } from "@/server/serializers";
import type { NoteDTO } from "@/types/kairos";

/**
 * Standalone notes: one private board per account.
 *
 * Every read and write goes through `scopedPrisma`, so a note id from another
 * account is simply not found. There is no history table and no undo snapshot:
 * a note is a sticky note, not a task.
 */

export async function listNotes(userId: string): Promise<NoteDTO[]> {
  const prisma = scopedPrisma(userId);
  const rows = await prisma.note.findMany({
    orderBy: [
      { pinned: "desc" },
      { position: "asc" },
      { updatedAt: "desc" },
      { id: "asc" },
    ],
  });
  return rows.map(serializeNote);
}

export async function createNote(userId: string, values: CreateNoteValues): Promise<NoteDTO> {
  const prisma = scopedPrisma(userId);
  const title = values.title ?? null;
  const content = sanitizeNoteHtml(values.content ?? "");
  if (!title && isEmptyNoteContent(content)) {
    throw new ServiceError("A note needs a title or some text.");
  }

  // New notes go to the top of their group: one step below the smallest
  // existing position, so nothing else has to be rewritten.
  const bounds = await prisma.note.aggregate({ _min: { position: true } });
  const position = (bounds._min.position ?? 0) - 1;

  const created = await prisma.note.create({
    data: {
      userId,
      title,
      content,
      color: values.color && isNoteColor(values.color) ? values.color : "default",
      pinned: values.pinned ?? false,
      position,
      labels: values.labels
        ? addNoteLabels([], values.labels.map(normalizeNoteLabel))
        : [],
    },
  });
  return serializeNote(created);
}

export async function updateNote(userId: string, values: UpdateNoteValues): Promise<NoteDTO> {
  const prisma = scopedPrisma(userId);
  const existing = await prisma.note.findUnique({ where: { id: values.id } });
  if (!existing) throw new ServiceError("Note not found.");

  const data: Prisma.NoteUncheckedUpdateInput = {};
  if (values.title !== undefined) data.title = values.title;
  if (values.content !== undefined) data.content = sanitizeNoteHtml(values.content);
  if (values.color !== undefined) {
    data.color = isNoteColor(values.color) ? values.color : "default";
  }
  if (values.pinned !== undefined) data.pinned = values.pinned;
  if (values.labels !== undefined) {
    data.labels = addNoteLabels([], values.labels.map(normalizeNoteLabel));
  }
  if (Object.keys(data).length === 0) throw new ServiceError("Nothing to update.");

  // A note must keep something on it: clearing both fields is a delete.
  const nextTitle = values.title !== undefined ? values.title : existing.title;
  const nextContent = values.content !== undefined ? values.content : existing.content;
  if (!nextTitle && isEmptyNoteContent(nextContent)) {
    throw new ServiceError("A note needs a title or some text.");
  }

  const updated = await prisma.note.update({ where: { id: values.id }, data });
  return serializeNote(updated);
}

/**
 * Persist a new board order after a drag. Positions are rewritten in one
 * transaction; `pinned` (optional) flips when the note is dropped across the
 * pinned/unpinned boundary. Ids that are not this account's are ignored.
 */
export async function reorderNotes(
  userId: string,
  values: ReorderNotesValues,
): Promise<NoteDTO[]> {
  const prisma = scopedPrisma(userId);
  return prisma.$transaction(async (tx) => {
    const rows = await tx.note.findMany({ select: { id: true } });
    const known = new Set(rows.map((row) => row.id));
    const ordered = values.orderedIds.filter((id) => known.has(id));

    for (const [index, id] of ordered.entries()) {
      await tx.note.update({ where: { id }, data: { position: index } });
    }

    if (values.pinned && known.has(values.pinned.id)) {
      await tx.note.update({
        where: { id: values.pinned.id },
        data: { pinned: values.pinned.pinned },
      });
    }

    const fresh = await tx.note.findMany({
      orderBy: [
        { pinned: "desc" },
        { position: "asc" },
        { updatedAt: "desc" },
        { id: "asc" },
      ],
    });
    return fresh.map(serializeNote);
  });
}

export async function deleteNote(userId: string, id: string): Promise<NoteDTO> {
  const prisma = scopedPrisma(userId);
  const existing = await prisma.note.findUnique({ where: { id } });
  if (!existing) throw new ServiceError("Note not found.");
  await prisma.note.delete({ where: { id } });
  return serializeNote(existing);
}
