import { after } from "next/server";
import { embedPending } from "@/server/embedding";
import { HttpError, readJson, respondTo } from "@/server/http";
import { hybridSearch } from "@/server/search";

const MAX_QUERY = 300;
const MAX_RESULTS = 20;

/** POST, so what people search for stays out of URLs and access logs. */
export async function POST(request: Request) {
  return respondTo(async (userId) => {
    const body = (await readJson(request)) as { query?: unknown; limit?: unknown } | null;
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    if (!query) throw new HttpError(400, "Type something to search for.");
    if (query.length > MAX_QUERY) throw new HttpError(400, `Keep a search under ${MAX_QUERY} characters.`);
    const limit = Math.min(MAX_RESULTS, Math.max(1, Math.trunc(Number(body?.limit)) || 10));
    const response = await hybridSearch(userId, query, limit);
    if (response.pending) after(() => embedPending({ userId }));
    return response;
  });
}
