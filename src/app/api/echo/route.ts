import { replyDirectly } from "@/server/echo/direct";
import { readJson, respond } from "@/server/http";
import { ownPagesOnly } from "@/server/limit";

/** Echo without the database. Has no session to check, so it only answers this site's own pages, and only in an outage. */
export async function POST(request: Request) {
  return respond(async () => {
    ownPagesOnly(request);
    return replyDirectly(await readJson(request));
  });
}
