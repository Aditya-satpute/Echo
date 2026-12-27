import assert from "node:assert/strict";
import { test } from "node:test";
import { pathWithin, readIdToken } from "../src/server/google";

const NOW = Date.UTC(2026, 11, 27);
const expected = { audience: "app", nonce: "n" };
const claims = { iss: "https://accounts.google.com", aud: "app", nonce: "n", exp: NOW / 1000 + 60, sub: "42", name: "Ann", email: "ann@example.com", email_verified: true };
const token = (changes = {}) => `x.${Buffer.from(JSON.stringify({ ...claims, ...changes })).toString("base64url")}.x`;

test("a good id token says who signed in", () => {
  assert.deepEqual(readIdToken(token(), expected, NOW), { subject: "42", name: "Ann", email: "ann@example.com", image: null });
});

test("an id token for someone else, another app or another time is refused", () => {
  for (const changes of [{ iss: "https://evil.example" }, { aud: "other" }, { nonce: "other" }, { exp: NOW / 1000 - 3600 }, { exp: undefined }, { sub: "" }]) {
    assert.throws(() => readIdToken(token(changes), expected, NOW), JSON.stringify(changes));
  }
  for (const broken of [undefined, "", "a.b.c"]) assert.throws(() => readIdToken(broken, expected, NOW));
});

test("an unverified email and an unsafe picture are left out", () => {
  const { email, image } = readIdToken(token({ email_verified: false, picture: "javascript:alert(1)" }), expected, NOW);
  assert.deepEqual([email, image], [null, null]);
});

test("signing in only leads to pages of this app", () => {
  for (const good of ["/", "/note/s-1", "/discussion?thread=a", "/tag/caf%C3%A9"]) assert.equal(pathWithin(good), good);
  for (const bad of [null, "", "note", "//evil.example", "/\\evil.example", "/\t/evil.example", "https://evil.example", "/api/session", "/signin?to=/", "/.//evil.example"]) {
    assert.equal(pathWithin(bad), "/", String(bad));
  }
});
