import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, USER_COOKIE } from "./lib/cookies";

/**
 * Sends people without a session to the sign-in screen. It only looks at whether the cookies are there, so the app still
 * opens while the database can't be reached. The API checks every session properly.
 */
export function proxy(request: NextRequest) {
  const { cookies, nextUrl } = request;
  if (cookies.has(SESSION_COOKIE) && cookies.has(USER_COOKIE)) return NextResponse.next();
  const url = new URL("/signin", nextUrl);
  if (nextUrl.pathname !== "/") url.searchParams.set("to", nextUrl.pathname + nextUrl.search);
  // A session without a user is from when browsers had guest accounts. Signing in keeps its notes.
  if (cookies.has(SESSION_COOKIE)) url.searchParams.set("notice", "guest");
  return NextResponse.redirect(url);
}

export const config = {
  // Not the API, the sign-in screen, or files.
  matcher: ["/((?!api/|signin$|_next/|.*\\.[a-z0-9]+$).*)"],
};
