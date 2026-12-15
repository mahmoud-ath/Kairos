"use server";

import {
  createNoteSchema,
  noteIdSchema,
  reorderNotesSchema,
  updateNoteSchema,
} from "@/lib/validation";
import { runAction } from "@/server/actions/helpers";
import { requireUserId } from "@/server/auth";
import { createNote, deleteNote, reorderNotes, updateNote } from "@/server/services/notes";
import type { ActionResult, NoteDTO } from "@/types/kairos";

/** Create a note from the Notes composer. */
export async function createNoteAction(input: unknown): Promise<ActionResult<NoteDTO>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const values = createNoteSchema.parse(input);
    return createNote(userId, values);
  });
}

/** Edit a note's title, text, colour or pin state. */
export async function updateNoteAction(input: unknown): Promise<ActionResult<NoteDTO>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const values = updateNoteSchema.parse(input);
    return updateNote(userId, values);
  });
}

/** Delete a note. Returns the removed note as a snapshot. */
export async function deleteNoteAction(input: unknown): Promise<ActionResult<NoteDTO>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const { id } = noteIdSchema.parse(input);
    return deleteNote(userId, id);
  });
}

/** Persist a dragged order on the notes board (and an optional pin flip). */
export async function reorderNotesAction(
  input: unknown,
): Promise<ActionResult<NoteDTO[]>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const values = reorderNotesSchema.parse(input);
    return reorderNotes(userId, values);
  });
}
