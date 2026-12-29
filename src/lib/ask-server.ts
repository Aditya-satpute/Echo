import { NO_GEMINI_KEY } from "./ask-status";
import { useUi } from "./ui-store";

/** What the server says when it can't do something. `message` is meant for the person. */
export class Declined extends Error {}

/** Throws if the server has no Gemini key, and tells the person how to add one. */
export function checkGeminiKey({ status }: Response) {
  if (status !== NO_GEMINI_KEY) return;
  const message = "Add a Gemini API key to use Echo: set GEMINI_API_KEY in .env, then restart the app.";
  useUi.getState().set({ keyMissing: true });
  useUi.getState().notify(message);
  throw new Declined(message);
}

/** Sends work to the server. On a first visit the session may still be on its way, so it waits for that a little. */
export async function askServer<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  for (let tries = 0; ; tries++) {
    const response = await fetch(`/api/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    if (response.ok) return response.json();
    if (response.status === 401 && tries < 4) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      continue;
    }
    checkGeminiKey(response);
    const { error } = await response.json().catch(() => ({ error: "" }));
    if (response.status === 400 || response.status === 429) throw new Declined(error);
    throw new Error(`${path}: ${response.status}`);
  }
}
