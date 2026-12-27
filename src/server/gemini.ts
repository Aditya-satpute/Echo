import "server-only";
import { env } from "./env";

export class GeminiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The most texts Gemini takes in one call. */
export const MAX_BATCH = 100;

/**
 * Turns texts into unit vectors, in order. Notes and questions are embedded differently on purpose:
 * Gemini places a question near the documents that answer it.
 */
export async function embedTexts(
  texts: string[],
  options: { task: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY"; dimensions: number; timeoutMs: number },
): Promise<Float32Array[]> {
  const model = `models/${env.embeddingModel()}`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/${model}:batchEmbedContents`, {
    method: "POST",
    // In a header rather than the URL, so the key stays out of logs.
    headers: { "content-type": "application/json", "x-goog-api-key": env.geminiKey() },
    body: JSON.stringify({
      requests: texts.map((text) => ({
        model,
        content: { parts: [{ text }] },
        taskType: options.task,
        outputDimensionality: options.dimensions,
      })),
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(options.timeoutMs),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new GeminiError(response.status, body?.error?.message ?? "Gemini did not answer.");
  const embeddings: { values: number[] }[] = body?.embeddings ?? [];
  if (embeddings.length !== texts.length || embeddings.some(({ values }) => values?.length !== options.dimensions)) {
    throw new GeminiError(502, "Gemini returned an unexpected shape.");
  }
  // Only full-size (3072) vectors arrive normalised.
  return embeddings.map(({ values }) => {
    const length = Math.hypot(...values) || 1;
    return Float32Array.from(values, (value) => value / length);
  });
}
