"use client";

import type { ReactNode } from "react";
import { useStore } from "@/lib/store";
import { EchoClip } from "./echo";

/**
 * Shows a page once the notes have been read from the browser. It sits inside each page and not in the frame around
 * them, because Next needs a layout to always render its page.
 */
export function WhenReady({ children }: { children: ReactNode }) {
  const status = useStore((state) => state.status);
  if (status === "ready") return children;
  if (status !== "arriving") return null;
  return (
    <div role="status" className="flex h-full animate-fade flex-col items-center justify-center gap-4 pb-16 text-soft">
      <EchoClip clip="thinking" className="w-24" />
      Getting your notes…
    </div>
  );
}
