"use client";

import { useEffect, useRef } from "react";
import { useUi } from "@/lib/ui-store";

export function ConfirmDialog() {
  const question = useUi((state) => state.question);
  const ask = useUi((state) => state.ask);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (question) dialog.current?.showModal();
  }, [question]);

  if (!question) return null;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      onClose={() => ask(null)}
      onClick={(event) => event.target === event.currentTarget && ask(null)}
      className="m-auto w-[min(320px,calc(100vw-32px))] rounded-lg bg-raised text-ink shadow-pop"
    >
      <div className="p-5 text-center">
        <h2 id="confirm-title" className="text-balance text-[16px] font-semibold">{question.title}</h2>
        <p className="mt-1.5 text-soft">{question.detail}</p>
        <div className="mt-5 grid gap-2">
          <button
            className="btn btn-danger"
            onClick={() => {
              question.onConfirm();
              ask(null);
            }}
          >
            {question.action}
          </button>
          <button autoFocus className="btn btn-secondary" onClick={() => ask(null)}>Cancel</button>
        </div>
      </div>
    </dialog>
  );
}
