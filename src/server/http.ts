import "server-only";
import { headers } from "next/headers";
import { MongoNetworkError, MongoServerSelectionError, type ObjectId } from "mongodb";
import { NO_GEMINI_KEY } from "@/lib/ask-status";
import { MissingGeminiKey } from "./env";
import { currentUserId } from "./session";

/** An error whose message is safe to show. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function respond(action: () => Promise<unknown>) {
  try {
    return Response.json((await action()) ?? { ok: true });
  } catch (error) {
    if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof MissingGeminiKey) {
      console.error(error.message);
      return Response.json({ error: "Echo needs a Gemini API key." }, { status: NO_GEMINI_KEY });
    }
    if (error instanceof MongoServerSelectionError || error instanceof MongoNetworkError) {
      return Response.json({ error: "The database can’t be reached." }, { status: 503 }); // db.ts has logged it.
    }
    console.error("Request failed:", error);
    return Response.json({ error: "Something went wrong on the server." }, { status: 503 });
  }
}

/**
 * For routes that need a user. The id always comes from the session, never from the request. Sync also says whose notes
 * it is sending, and is refused if someone else has signed in on that browser since.
 */
export function respondTo(action: (userId: ObjectId) => Promise<unknown>) {
  return respond(async () => {
    const userId = await currentUserId();
    const meant = (await headers()).get("x-echo-user");
    if (!userId || (meant && meant !== userId.toHexString())) throw new HttpError(401, "No session.");
    return action(userId);
  });
}

/** Notes carry their images, so this is generous. Hosts such as Vercel stop at 4.5 MB themselves. */
const MAX_BODY = 4_000_000;

export async function readJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > MAX_BODY) throw new HttpError(413, "Too large to sync.");
  const body = await request.text().catch(() => {
    throw new HttpError(400, "The request was cut off."); // The tab closed. It sends again next time.
  });
  if (Buffer.byteLength(body) > MAX_BODY) throw new HttpError(413, "Too large to sync.");
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, "The body is not JSON.");
  }
}
