import { after } from "next/server";
import { embedPending } from "@/server/embedding";
import { readJson, respondTo } from "@/server/http";
import { deleteNote, saveNote } from "@/server/notes";

export async function PUT(request: Request, { params }: RouteContext<"/api/notes/[id]">) {
  const { id } = await params;
  return respondTo(async (userId) => {
    await saveNote(userId, id, await readJson(request));
    // Saving never waits for Gemini. If this fails the note stays queued, and the next save or search retries it.
    after(() => embedPending({ userId }));
  });
}

export async function DELETE(_request: Request, { params }: RouteContext<"/api/notes/[id]">) {
  const { id } = await params;
  return respondTo((userId) => deleteNote(userId, id));
}
