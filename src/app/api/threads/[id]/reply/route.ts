import { after } from "next/server";
import { remember } from "@/server/echo/memory";
import { reply } from "@/server/echo/reply";
import { readJson, respondTo } from "@/server/http";
import { fieldsOf, idOf } from "@/server/input";

/** Answers one message of a discussion. Asking again for the same message returns the same answer. */
export async function POST(request: Request, { params }: RouteContext<"/api/threads/[id]/reply">) {
  const { id } = await params;
  return respondTo(async (userId) => {
    const { messageId } = fieldsOf(await readJson(request));
    const answer = await reply(userId, idOf(id), idOf(messageId));
    // The person has their answer. Remembering it can take its time.
    after(() => remember(userId, id));
    return answer;
  });
}
