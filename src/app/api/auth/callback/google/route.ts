import { connection } from "next/server";
import { completeSignIn } from "@/server/signin";

/** Google sends people back here. This address has to be registered with Google: see README.md. */
export async function GET(request: Request) {
  await connection();
  return completeSignIn(request);
}
