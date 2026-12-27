import { connection } from "next/server";
import { startSignIn } from "@/server/signin";

export async function GET(request: Request) {
  await connection();
  return startSignIn(request);
}
