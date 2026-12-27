import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { env } from "./env";

/** Google's OpenID Connect sign-in: the authorization code flow with PKCE. */
const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
export const CALLBACK = "/api/auth/callback/google";

/** What this browser must still know when Google sends it back. */
export interface Attempt {
  state: string;
  nonce: string;
  verifier: string;
  redirectUri: string;
  to: string;
}

export interface Profile {
  subject: string;
  name: string | null;
  email: string | null;
  image: string | null;
}

const random = () => randomBytes(32).toString("base64url");

export function beginGoogle(origin: string, to: string) {
  const attempt: Attempt = { state: random(), nonce: random(), verifier: random(), redirectUri: origin + CALLBACK, to };
  const url = new URL(AUTHORIZE);
  url.search = new URLSearchParams({
    client_id: env.googleId(),
    redirect_uri: attempt.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), attempt };
}

/** Trades the code for who the person is. Errors carry Google's error code, never the code or a token. */
export async function finishGoogle(code: string, { verifier, redirectUri, nonce }: Attempt): Promise<Profile> {
  const response = await fetch(TOKEN, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: env.googleId(),
      client_secret: env.googleSecret(),
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Google refused the code: ${response.status} ${String(answer.error).slice(0, 60)}`);
  return readIdToken(answer.id_token, { audience: env.googleId(), nonce });
}

/**
 * Reads who signed in. The signature isn't checked, which OpenID Connect allows because the token came straight from
 * Google over TLS. Never use this on a token that came from a browser.
 */
export function readIdToken(token: unknown, expected: { audience: string; nonce: string }, now = Date.now()): Profile {
  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString());
  } catch {
    throw new Error("Google sent an id token that can't be read.");
  }
  const wrong =
    (!ISSUERS.includes(claims.iss as string) && "issuer") ||
    (claims.aud !== expected.audience && "audience") ||
    (claims.nonce !== expected.nonce && "nonce") ||
    (!(Number(claims.exp) * 1000 > now - 60_000) && "expiry") ||
    ((typeof claims.sub !== "string" || !claims.sub) && "subject");
  if (wrong) throw new Error(`Google's id token has the wrong ${wrong}.`);
  const text = (value: unknown, max: number) => (typeof value === "string" && value ? value.slice(0, max) : null);
  return {
    subject: claims.sub as string,
    name: text(claims.name, 200),
    email: claims.email_verified === true ? text(claims.email, 320) : null,
    image: typeof claims.picture === "string" && claims.picture.startsWith("https://") ? text(claims.picture, 1000) : null,
  };
}

/** A path inside this app, or home. Anything else could send people to another site after signing in. */
export function pathWithin(value: string | null | undefined) {
  if (!value?.startsWith("/") || value.length > 1000) return "/";
  const base = "http://here.invalid";
  const url = URL.parse(value, base);
  if (url?.origin !== base || /^\/(api|signin)(\/|$)/.test(url.pathname) || url.pathname.startsWith("//")) return "/";
  return url.pathname + url.search;
}
