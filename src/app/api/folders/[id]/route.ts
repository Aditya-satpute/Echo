import { readJson, respondTo } from "@/server/http";
import { deleteFolder, saveFolder } from "@/server/notes";

export async function PUT(request: Request, { params }: RouteContext<"/api/folders/[id]">) {
  const { id } = await params;
  return respondTo(async (userId) => saveFolder(userId, id, await readJson(request)));
}

export async function DELETE(_request: Request, { params }: RouteContext<"/api/folders/[id]">) {
  const { id } = await params;
  return respondTo((userId) => deleteFolder(userId, id));
}
