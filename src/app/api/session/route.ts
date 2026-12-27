import { readJson, respond } from "@/server/http";
import { fieldsOf } from "@/server/input";
import { closeSession, describePerson } from "@/server/session";

export async function POST(request: Request) {
  return respond(async () => describePerson(fieldsOf(await readJson(request)).known));
}

export async function DELETE() {
  return respond(closeSession);
}
