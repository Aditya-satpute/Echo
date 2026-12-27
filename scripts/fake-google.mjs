// Stands in for Google's token service while testing sign-in. Loaded only with NODE_OPTIONS, see check-signin.mts.
// The test puts who signs in, and the challenge the app sent, into the code itself.
import { createHash } from "node:crypto";

const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (String(input?.url ?? input) !== "https://oauth2.googleapis.com/token") return real(input, init);
  const sent = new URLSearchParams(init.body);
  const { challenge, ...claims } = JSON.parse(Buffer.from(sent.get("code"), "base64url").toString());
  const proof = createHash("sha256").update(sent.get("code_verifier") ?? "").digest("base64url");
  if (proof !== challenge) return Response.json({ error: "invalid_grant" }, { status: 400 });
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = { iss: "https://accounts.google.com", aud: sent.get("client_id"), exp: Date.now() / 1000 + 3600, email_verified: true, ...claims };
  return Response.json({ id_token: `${part({ alg: "RS256" })}.${part(token)}.fake` });
};
