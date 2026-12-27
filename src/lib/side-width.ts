import { useSyncExternalStore } from "react";

/** The sidebar's width in pixels. theme-script.ts puts a saved width back before the first paint. */
export const SIDE = { min: 200, max: 480, usual: 248 };

const listeners = new Set<() => void>();

function sideWidth() {
  return parseInt(document.documentElement.style.getPropertyValue("--side-width")) || SIDE.usual;
}

export function setSideWidth(width: number) {
  const next = Math.round(Math.min(SIDE.max, innerWidth / 2, Math.max(SIDE.min, width)));
  document.documentElement.style.setProperty("--side-width", `${next}px`);
  listeners.forEach((listener) => listener());
}

export function saveSideWidth() {
  try {
    localStorage.setItem("side-width", String(sideWidth()));
  } catch {
    // Private windows can refuse storage. The width still applies to this visit.
  }
}

export function useSideWidth() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    sideWidth,
    () => SIDE.usual,
  );
}
