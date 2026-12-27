import { connection } from "next/server";
import { respondTo } from "@/server/http";
import { readLibrary } from "@/server/notes";

export async function GET() {
  await connection(); // Next tries to prerender a GET at build time. This stops it before the session is read.
  return respondTo(readLibrary);
}
