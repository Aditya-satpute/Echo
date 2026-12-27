import { respond } from "@/server/http";
import { ensureUser } from "@/server/session";

export async function POST() {
  return respond(async () => ({ userId: (await ensureUser()).toHexString() }));
}
