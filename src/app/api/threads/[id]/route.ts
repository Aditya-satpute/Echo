import { after } from "next/server";
import { remember } from "@/server/echo/memory";
import { readJson, respondTo } from "@/server/http";
import { deleteThread, saveThread } from "@/server/threads";

export async function PUT(request: Request, { params }: RouteContext<"/api/threads/[id]">) {
  const { id } = await params;
  return respondTo(async (userId) => {
    if (await saveThread(userId, id, await readJson(request))) after(() => remember(userId, id));
  });
}

export async function DELETE(_request: Request, { params }: RouteContext<"/api/threads/[id]">) {
  const { id } = await params;
  return respondTo((userId) => deleteThread(userId, id));
}
