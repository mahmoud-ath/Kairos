import type { Metadata } from "next";

import { NotesView } from "@/components/notes/notes-view";
import { viewMetadata } from "@/lib/site";
import { getRequestContext } from "@/server/context";
import { listNotes } from "@/server/services/notes";

export const metadata: Metadata = viewMetadata({
  title: "Notes",
  description:
    "A private board of sticky notes in Kairos — capture a thought, give it a colour, pin the important ones.",
  path: "/notes",
});

/**
 * The notes page. Server Component: reads this account's notes and hands them
 * to the interactive board, which owns creation, editing and pinning.
 */
export default async function NotesPage() {
  const ctx = await getRequestContext();
  const notes = await listNotes(ctx.userId);
  return <NotesView initialNotes={notes} />;
}
