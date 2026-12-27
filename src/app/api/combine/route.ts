import { combine } from "@/server/insight/combine";
import { respondToSent } from "@/server/limit";

/** A new note written from several. Nothing is saved here: the browser creates the note. */
export async function POST(request: Request) {
  return respondToSent(request, "combine", combine);
}
