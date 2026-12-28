import { USER_COOKIE } from "./cookies";
import { readRecord } from "./storage";

/** The record of what the server has, which also says whose notes this browser holds. */
export const SYNCED = "synced";
export const PERSON = "person";

export interface Person {
  name: string | null;
  email: string | null;
  image: string | null;
  /** Has no account to show or sign out of. */
  guest?: boolean;
}

function signedIn() {
  return document.cookie.match(new RegExp(`(?:^|; )${USER_COOKIE}=([^;]+)`))?.[1];
}

/** Whose notes are here: the person who is signed in, someone else, or nobody known yet. */
export async function ownerHere(): Promise<"them" | "other" | "nobody"> {
  const user = signedIn();
  const owner = (await readRecord<{ userId: string }>(SYNCED))?.userId;
  if (!owner) return "nobody";
  return !user || owner === user ? "them" : "other";
}
