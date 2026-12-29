import "server-only";

const read = (name: string) => process.env[name]?.trim() || undefined;

function required(name: string) {
  const value = read(name);
  if (!value) throw new Error(`${name} is not set. Add it to .env and restart the server.`);
  return value;
}

/** Echo can't think without a Gemini key. The browser is told, so the person knows what to add. */
export class MissingGeminiKey extends Error {}

function geminiKey() {
  const value = read("GEMINI_API_KEY");
  if (!value) throw new MissingGeminiKey("GEMINI_API_KEY is not set. Add it to .env and restart the server.");
  return value;
}

/** Read when used, not on import, so a build works without secrets. */
export const env = {
  mongoUri: () => required("MONGODB_URI"),
  mongoDb: () => required("MONGODB_DB"),
  /** Off for now: the app opens without the sign-in screen, and each browser gets a guest account. */
  signInRequired: () => read("SIGN_IN_REQUIRED") === "true",
  googleId: () => required("AUTH_GOOGLE_ID"),
  googleSecret: () => required("AUTH_GOOGLE_SECRET"),
  /** Where the app is reached, if the request headers don't say it right, such as "https://example.com". */
  publicUrl: () => read("AUTH_URL"),
  geminiKey,
  embeddingModel: () => read("GEMINI_EMBEDDING_MODEL") ?? "gemini-embedding-001",
  /** Answers, rewrites questions and summarises. The second one steps in when the first is overloaded. */
  chatModels: () => [
    read("GEMINI_CHAT_MODEL") ?? "gemini-3.5-flash-lite",
    read("GEMINI_FALLBACK_MODEL") ?? "gemini-3.1-flash-lite",
  ],
  /** The most tokens one answer may read. Models allow far more, but long prompts cost more and dilute attention. */
  contextTokens: () => Number(read("ECHO_CONTEXT_TOKENS")) || 12_000,
  /** Replies one person may ask for in a day. */
  dailyReplies: () => Number(read("ECHO_DAILY_REPLIES")) || 300,
};
