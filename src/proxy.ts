import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, USER_COOKIE } from "./lib/cookies";
import { env } from "./server/env";

/**
 * Sends people without a session to the sign-in screen. It only looks at whether the cookies are there, so the app still
 * opens while the database can't be reached. The API checks every session properly.
 */
export function proxy(request: NextRequest) {
  const { cookies, nextUrl } = request;
  const atSignIn = nextUrl.pathname === "/signin";
  if (!env.signInRequired()) return atSignIn ? NextResponse.redirect(new URL("/", nextUrl)) : NextResponse.next();
  if (atSignIn) return NextResponse.next();
  if (cookies.has(SESSION_COOKIE) && cookies.has(USER_COOKIE)) return NextResponse.next();
  const url = new URL("/signin", nextUrl);
  if (nextUrl.pathname !== "/") url.searchParams.set("to", nextUrl.pathname + nextUrl.search);
  // A session without a user is a guest. Signing in keeps its notes.
  if (cookies.has(SESSION_COOKIE)) url.searchParams.set("notice", "guest");
  return NextResponse.redirect(url);
}

export const config = {
  // Not the API or files.
  matcher: ["/((?!api/|_next/|.*\\.[a-z0-9]+$).*)"],
};
