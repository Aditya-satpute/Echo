import { useEffect, useState } from "react";
import type { SearchResponse } from "./types";

/** Long enough to skip most half-typed words, since each question sent may cost an embedding. */
const PAUSE = 300;

interface Outcome {
  query: string;
  response: SearchResponse | null;
}

/**
 * Asks the server for hybrid results once typing pauses. `response` is only ever for the current query,
 * so a slow answer to an earlier one can't replace it.
 */
export function useSearch(query: string) {
  const asked = query.trim();
  const [outcome, setOutcome] = useState<Outcome>({ query: "", response: null });

  useEffect(() => {
    if (asked.length < 2) return;
    const stopper = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/search", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ query: asked }),
          signal: stopper.signal,
        });
        if (!response.ok) throw new Error(`Search: ${response.status}`);
        const found: SearchResponse = await response.json();
        if (!stopper.signal.aborted) setOutcome({ query: asked, response: found });
      } catch (error) {
        if (stopper.signal.aborted) return;
        console.warn("Searching this browser only.", error);
        setOutcome({ query: asked, response: null });
      }
    }, PAUSE);
    return () => {
      clearTimeout(timer);
      stopper.abort();
    };
  }, [asked]);

  const answered = outcome.query === asked;
  return {
    loading: asked.length >= 2 && !answered,
    failed: asked.length >= 2 && answered && !outcome.response,
    response: answered && asked ? outcome.response : null,
  };
}
