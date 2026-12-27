import "server-only";

const read = (name: string) => process.env[name]?.trim() || undefined;

function required(name: string) {
  const value = read(name);
  if (!value) throw new Error(`${name} is not set. Add it to .env and restart the server.`);
  return value;
}

/** Read when used, not on import, so a build works without secrets. */
export const env = {
  mongoUri: () => required("MONGODB_URI"),
  mongoDb: () => required("MONGODB_DB"),
  geminiKey: () => required("GEMINI_API_KEY"),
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
