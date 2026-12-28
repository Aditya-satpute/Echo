import { ObjectId } from "mongodb";
import { after } from "next/server";
import { embedPending } from "@/server/embedding";
import { readJson, respond } from "@/server/http";
import { fieldsOf } from "@/server/input";
import { closeSession, describePerson } from "@/server/session";
import { giveStarter } from "@/server/starter";

export async function POST(request: Request) {
  return respond(async () => {
    const person = await describePerson(fieldsOf(await readJson(request)).known);
    if (person.starter) {
      const userId = new ObjectId(person.userId);
      await giveStarter(userId);
      after(() => embedPending({ userId }));
    }
    return person;
  });
}

export async function DELETE() {
  return respond(closeSession);
}
