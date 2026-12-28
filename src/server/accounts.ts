import "server-only";
import { MongoServerError, ObjectId } from "mongodb";
import { database } from "./db";
import type { Profile } from "./google";

/**
 * Finds the person behind a Google account, or makes them. If this browser still has a guest from before sign-in, that
 * guest becomes the person, with all its notes. A guest can't join someone who already exists: then the browser sends
 * its notes to them instead (see sync.ts).
 */
export async function personFor({ subject, ...profile }: Profile, current: ObjectId | null): Promise<ObjectId> {
  const { users } = await database();
  const accounts = { $elemMatch: { provider: "google" as const, subject } };
  for (let tries = 0; ; tries++) {
    const now = new Date();
    const known = await users.findOneAndUpdate({ accounts }, { $set: { ...profile, lastSeenAt: now } }, { projection: { _id: 1 } });
    if (known) return known._id;
    const joined = { ...profile, kind: "member" as const, accounts: [{ provider: "google" as const, subject, linkedAt: now }], lastSeenAt: now };
    try {
      if (current) {
        // A guest from before the starter notes gets them now, as anyone new does.
        await users.updateOne({ _id: current, kind: "guest", starter: { $exists: false } }, { $set: { starter: "due" } });
        const { matchedCount } = await users.updateOne({ _id: current, kind: "guest" }, { $set: joined });
        if (matchedCount) return current;
      }
      const _id = new ObjectId();
      await users.insertOne({ _id, ...joined, starter: "due", createdAt: now });
      return _id;
    } catch (error) {
      // Signed in twice at the same moment. The other one made the person, so look again.
      if (!(error instanceof MongoServerError && error.code === 11000) || tries) throw error;
    }
  }
}
