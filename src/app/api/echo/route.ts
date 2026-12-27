import { replyDirectly } from "@/server/echo/direct";
import { HttpError, readJson, respond } from "@/server/http";

/** Echo without the database. Has no session to check, so it only answers this site's own pages, and only in an outage. */
export async function POST(request: Request) {
  return respond(async () => {
    const origin = request.headers.get("origin");
    if (!origin || new URL(origin).host !== request.headers.get("host")) throw new HttpError(403, "Not from here.");
    return replyDirectly(await readJson(request));
  });
}
