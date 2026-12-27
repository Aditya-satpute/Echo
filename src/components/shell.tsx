"use client";

import { X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { PERSON, type Person } from "@/lib/owner";
import { onExternalSave, readRecord } from "@/lib/storage";
import { useStore } from "@/lib/store";
import { startSync } from "@/lib/sync";
import { useUi } from "@/lib/ui-store";
import { ConfirmDialog } from "./confirm-dialog";
import { SearchDialog } from "./search-dialog";
import { SideHandle } from "./side-handle";
import { Sidebar } from "./sidebar";

export function Shell({ children }: { children: ReactNode }) {
  const status = useStore((state) => state.status);
  const { sidebarOpen, sidebarHidden, searchOpen, saveFailed, toast, set, dismiss } = useUi();
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    void useStore.persist.rehydrate();
    return onExternalSave(() => void useStore.persist.rehydrate());
  }, []);

  const read = status === "ready" || status === "arriving";
  useEffect(() => (read ? startSync() : undefined), [read]);

  // Only the tab that syncs asks the server who this is. The others, and an offline start, read what it wrote down.
  useEffect(() => {
    if (status !== "ready") return;
    readRecord<Person>(PERSON).then(
      (person) => person && !useUi.getState().person && useUi.getState().set({ person }),
      () => {},
    );
  }, [status]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        useUi.getState().set({ searchOpen: true });
      }
      if ((event.ctrlKey || event.metaKey) && event.key === "\\") {
        event.preventDefault();
        useUi.getState().set({ sidebarHidden: !useUi.getState().sidebarHidden });
      }
      if (event.key === "Escape") useUi.getState().set({ sidebarOpen: false });
    };
    // Capture, because the editor also listens for Ctrl+K.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  if (status === "failed") {
    return (
      <main className="mx-auto max-w-md px-6 py-24">
        <h1 className="text-xl font-semibold">Your notes couldn’t be opened</h1>
        <p className="mt-2 text-soft">
          This browser refused access to its storage. Nothing has been changed. Private windows and blocked site data
          are the usual causes.
        </p>
        <button className="btn btn-primary mt-4" onClick={() => location.reload()}>
          Try again
        </button>
      </main>
    );
  }

  return (
    <div className="flex h-dvh overflow-hidden">
      {sidebarOpen && (
        <button
          aria-label="Close menu"
          className="fixed inset-0 z-30 animate-fade bg-black/40 md:hidden"
          onClick={() => set({ sidebarOpen: false })}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-62 shrink-0 overflow-hidden border-line bg-side md:static md:translate-x-0 ${
          resizing ? "" : "transition-[transform,width,visibility] duration-200 ease-in-out"
        } ${
          sidebarOpen ? "visible translate-x-0" : "invisible -translate-x-full"
        } ${sidebarHidden ? "md:invisible md:w-0" : "border-r md:visible md:w-[min(var(--side-width),50vw)]"}`}
      >
        {status === "ready" && <Sidebar />}
      </aside>
      {!sidebarHidden && <SideHandle resizing={resizing} setResizing={setResizing} />}

      <div className="flex min-w-0 flex-1 flex-col">
        {saveFailed && (
          <p role="alert" className="border-b border-line bg-hover px-4 py-2 text-danger">
            Your last change isn’t saved. This browser’s storage may be full. Copy anything important before closing.
          </p>
        )}
        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      </div>

      {searchOpen && status === "ready" && <SearchDialog />}
      <ConfirmDialog />

      <div aria-live="polite" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2">
        {toast && (
          <div className="flex animate-rise items-center gap-2 rounded-lg bg-raised py-1.5 pl-4 pr-1.5 shadow-pop">
            <span>{toast.text}</span>
            {toast.undo && (
              <button
                className="btn btn-ghost h-7! text-primary"
                onClick={() => {
                  toast.undo?.();
                  dismiss();
                }}
              >
                Undo
              </button>
            )}
            <button aria-label="Dismiss" className="btn-icon" onClick={dismiss}>
              <X size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
