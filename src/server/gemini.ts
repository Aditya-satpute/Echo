import "server-only";
import { env, MissingGeminiKey } from "./env";

export class GeminiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, timeoutMs: number, body?: object): Promise<T> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/${path}`, {
    method: body ? "POST" : "GET",
    // In a header rather than the URL, so the key stays out of logs.
    headers: { "content-type": "application/json", "x-goog-api-key": env.geminiKey() },
    body: body && JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new GeminiError(response.status, result?.error?.message ?? "Gemini did not answer.");
  return result;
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
  const body = await call<{ embeddings?: { values: number[] }[] }>(`${model}:batchEmbedContents`, options.timeoutMs, {
    requests: texts.map((text) => ({
      model,
      content: { parts: [{ text }] },
      taskType: options.task,
      outputDimensionality: options.dimensions,
    })),
  });
  const embeddings = body.embeddings ?? [];
  if (embeddings.length !== texts.length || embeddings.some(({ values }) => values?.length !== options.dimensions)) {
    throw new GeminiError(502, "Gemini returned an unexpected shape.");
  }
  // Only full-size (3072) vectors arrive normalised.
  return embeddings.map(({ values }) => {
    const length = Math.hypot(...values) || 1;
    return Float32Array.from(values, (value) => value / length);
  });
}

export interface Prompt {
  system: string;
  text: string;
}

export interface Usage {
  model: string;
  input: number;
  output: number;
}

const contentsOf = ({ system, text }: Prompt) => ({
  systemInstruction: { parts: [{ text: system }] },
  contents: [{ role: "user", parts: [{ text }] }],
});

/**
 * Asks for JSON in a given shape. If a model is overloaded, slow, out of quota or cut short, the next one is tried and
 * then the first again, so one busy model does not mean no answer. `timeoutMs` is for each try.
 * `think` lets the model reason first: slower and better. That counts towards `maxOutput`.
 */
export async function generateJson<T>(
  prompt: Prompt,
  options: { schema: object; maxOutput: number; timeoutMs: number; temperature?: number; think?: "medium" | "high" },
): Promise<{ value: T; usage: Usage }> {
  let failure: unknown;
  const [first, ...others] = new Set(env.chatModels());
  const spent = new Set<string>();
  for (const model of [first, ...others, first]) {
    if (spent.has(model)) continue;
    try {
      const result = await call<{
        candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
        usageMetadata?: { promptTokenCount?: number; totalTokenCount?: number };
      }>(`models/${model}:generateContent`, options.timeoutMs, {
        ...contentsOf(prompt),
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: options.schema,
          maxOutputTokens: options.maxOutput,
          temperature: options.temperature ?? 0.3,
          // The fallback model can think for over a minute at "high".
          ...(options.think && { thinkingConfig: { thinkingLevel: model === first ? options.think : "low" } }),
        },
      });
      const [candidate] = result.candidates ?? [];
      if (candidate?.finishReason !== "STOP") {
        throw new GeminiError(502, `The answer stopped early: ${candidate?.finishReason ?? "blocked"}.`);
      }
      const written = candidate.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? "").join("") ?? "";
      const input = result.usageMetadata?.promptTokenCount ?? 0;
      return {
        value: JSON.parse(written) as T,
        usage: { model, input, output: (result.usageMetadata?.totalTokenCount ?? input) - input },
      };
    } catch (error) {
      if (error instanceof MissingGeminiKey) throw error;
      failure = error;
      // A wrong key or a malformed request fails the same way everywhere.
      if (error instanceof GeminiError && [400, 401, 403].includes(error.status)) break;
      if (error instanceof GeminiError && error.status === 429) spent.add(model);
    }
  }
  throw failure;
}

/** Gemini's own count. The prompt is measured exactly as it will be sent. */
export async function countTokens(prompt: Prompt) {
  const [model] = env.chatModels();
  const { totalTokens } = await call<{ totalTokens: number }>(`models/${model}:countTokens`, 5000, {
    generateContentRequest: { model: `models/${model}`, ...contentsOf(prompt) },
  });
  return totalTokens;
}

export interface Limits {
  input: number;
  output: number;
}

/** Used if the models can't be asked. Smaller than any current model. */
const CAUTIOUS: Limits = { input: 32_000, output: 8000 };
const limits = new Map<string, Limits>();

/** The smallest limits among the models that may answer, as published by the API. */
export async function modelLimits(): Promise<Limits> {
  const all = await Promise.all(
    env.chatModels().map(async (model) => {
      const known = limits.get(model);
      if (known) return known;
      try {
        const found = await call<{ inputTokenLimit: number; outputTokenLimit: number }>(`models/${model}`, 5000);
        const limit = { input: found.inputTokenLimit, output: found.outputTokenLimit };
        limits.set(model, limit);
        return limit;
      } catch {
        return CAUTIOUS;
      }
    }),
  );
  return { input: Math.min(...all.map(({ input }) => input)), output: Math.min(...all.map(({ output }) => output)) };
}
