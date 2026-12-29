import { create } from "zustand";
import type { Person } from "./owner";

interface Toast {
  text: string;
  undo?: () => void;
}

/** Something that can't be undone, waiting for a yes. */
interface Question {
  title: string;
  detail: string;
  action: string;
  onConfirm: () => void;
}

interface UiState {
  searchOpen: boolean;
  /** The drawer on small screens. */
  sidebarOpen: boolean;
  /** Collapsed on large screens. */
  sidebarHidden: boolean;
  saveFailed: boolean;
  /** The server had no Gemini key the last time Echo was asked. */
  keyMissing: boolean;
  toast: Toast | null;
  question: Question | null;
  /** Who is signed in. Null until known. */
  person: Person | null;
  set: (patch: Partial<Pick<UiState, "searchOpen" | "sidebarOpen" | "sidebarHidden" | "saveFailed" | "keyMissing" | "person">>) => void;
  notify: (text: string, undo?: () => void) => void;
  dismiss: () => void;
  ask: (question: Question | null) => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Transient interface state. Nothing here is saved. */
export const useUi = create<UiState>((set) => ({
  searchOpen: false,
  sidebarOpen: false,
  sidebarHidden: false,
  saveFailed: false,
  keyMissing: false,
  toast: null,
  question: null,
  person: null,
  set: (patch) => set(patch),
  notify: (text, undo) => {
    clearTimeout(timer);
    set({ toast: { text, undo } });
    timer = setTimeout(() => set({ toast: null }), 6000);
  },
  dismiss: () => set({ toast: null }),
  ask: (question) => set({ question }),
}));
