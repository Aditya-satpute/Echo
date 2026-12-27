import "server-only";
import { cookies } from "next/headers";
import { personFor } from "./accounts";
import { isReachable } from "./db";
import { env } from "./env";
import { beginGoogle, finishGoogle, pathWithin, type Attempt } from "./google";
import { currentUserId, openSession } from "./session";

/** Holds the attempt while the person is at Google, so only the browser that started can finish. */
const COOKIE = "echo_signin";
const PATH = "/api/auth";

function originOf(request: Request) {
  const fixed = env.publicUrl();
  if (fixed) return new URL(fixed).origin;
  // Behind a proxy, request.url holds the inner address. Google only accepts addresses registered with it.
  const first = (name: string) => request.headers.get(name)?.split(",")[0].trim();
  const url = new URL(request.url);
  return `${first("x-forwarded-proto") ?? url.protocol.slice(0, -1)}://${first("x-forwarded-host") ?? first("host") ?? url.host}`;
}

const go = (location: string) => new Response(null, { status: 303, headers: { location, "cache-control": "no-store" } });

/** Back to the sign-in screen, which has words for each notice. */
const back = (notice: "cancelled" | "failed" | "offline", to: string) => go(`/signin?${new URLSearchParams({ notice, to })}`);

export async function startSignIn(request: Request) {
  const to = pathWithin(new URL(request.url).searchParams.get("to"));
  try {
    const { url, attempt } = beginGoogle(originOf(request), to);
    (await cookies()).set(COOKIE, JSON.stringify(attempt), {
      httpOnly: true,
      sameSite: "lax", // Not strict: the browser must send it when Google sends the person back.
      secure: process.env.NODE_ENV === "production",
      path: PATH,
      maxAge: 600,
    });
    return go(url);
  } catch (error) {
    console.error("Sign-in can't start:", error instanceof Error ? error.message : error);
    return back("failed", to);
  }
}

export async function completeSignIn(request: Request) {
  const jar = await cookies();
  const attempt = readAttempt(jar.get(COOKIE)?.value);
  jar.set(COOKIE, "", { path: PATH, maxAge: 0 }); // One use only.
  const to = pathWithin(attempt?.to);
  const { searchParams } = new URL(request.url);
  if (!attempt || searchParams.get("state") !== attempt.state) return back("failed", to);
  const code = searchParams.get("code");
  if (!code) return back(searchParams.get("error") === "access_denied" ? "cancelled" : "failed", to);
  try {
    if (!(await isReachable())) return back("offline", to);
    const profile = await finishGoogle(code, attempt);
    await openSession(await personFor(profile, await currentUserId()));
    return go(to);
  } catch (error) {
    console.error("Sign-in failed:", error instanceof Error ? error.message : error);
    return back("failed", to);
  }
}

function readAttempt(value: string | undefined): Attempt | null {
  try {
    const attempt = JSON.parse(value ?? "");
    return typeof attempt?.state === "string" && attempt.state ? attempt : null;
  } catch {
    return null;
  }
}
