import { relate } from "@/server/insight/relate";
import { respondToSent } from "@/server/limit";

/** Groups of connected notes, each connection with its reason and a quote from both sides. */
export async function POST(request: Request) {
  return respondToSent(request, "relations", relate);
}
