"use client";

import type { ReactNode } from "react";
import { useStore } from "@/lib/store";

/**
 * Shows a page once the notes have been read from the browser. It sits inside each page and not in the frame around
 * them, because Next needs a layout to always render its page.
 */
export function WhenReady({ children }: { children: ReactNode }) {
  return useStore((state) => state.status) === "ready" ? children : null;
}
