/** What the server says when it can't do something. `message` is meant for the person. */
export class Declined extends Error {}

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
    const { error } = await response.json().catch(() => ({ error: "" }));
    if (response.status === 400 || response.status === 429) throw new Declined(error);
    throw new Error(`${path}: ${response.status}`);
  }
}
