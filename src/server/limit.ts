import "server-only";
import { isReachable } from "./db";
import { HttpError, readJson, respond } from "./http";
import { currentUserId } from "./session";

const recent = new Map<string, number[]>();

/** Refuses a caller that has asked `most` times in the last minute. Counted in memory, so per server. */
export function limit(name: string, most: number) {
  const now = Date.now();
  for (const [key, times] of recent) if (now - times[times.length - 1] > 60_000) recent.delete(key);
  const times = (recent.get(name) ?? []).filter((at) => now - at < 60_000);
  if (times.length >= most) throw new HttpError(429, "That’s a lot at once. Give me a minute.");
  recent.set(name, [...times, now]);
}

/** Without a session, at least answer only this site's own pages. */
export function ownPagesOnly(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== request.headers.get("host")) throw new HttpError(403, "Not from here.");
}

/**
 * For work on notes that the browser sends along, which needs no database. The person must be known, except while the
 * database can't be reached: then everyone shares one allowance.
 */
export function respondToSent(request: Request, name: string, action: (body: unknown) => Promise<unknown>) {
  return respond(async () => {
    const userId = await currentUserId().catch(() => null);
    if (userId) limit(`${name} ${userId.toHexString()}`, 6);
    else {
      if (await isReachable()) throw new HttpError(401, "No session.");
      ownPagesOnly(request);
      limit(name, 10);
    }
    return action(await readJson(request));
  });
}
