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
};
