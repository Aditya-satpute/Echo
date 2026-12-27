"use client";

import { Check } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  /** Set on every item of a menu that picks a value. */
  checked?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

const WIDTH = 220;
const MAX_HEIGHT = 320;

/** A button that opens a floating list. Fixed to the window, so a scrolling parent can't clip it. */
export function Menu(props: { label: string; className: string; children: ReactNode; items: MenuItem[] }) {
  const { label, className, children, items } = props;
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number; height: number } | null>(null);
  const open = at !== null;

  const show = () => {
    const box = trigger.current!.getBoundingClientRect();
    const wanted = Math.min(MAX_HEIGHT, items.length * 28 + 8);
    const below = innerHeight - box.bottom - 12;
    const above = box.top - 12;
    const left = Math.max(8, Math.min(box.left, innerWidth - WIDTH - 8));
    setAt(
      below >= wanted || below >= above
        ? { left, top: box.bottom + 4, height: Math.min(wanted, below) }
        : { left, bottom: innerHeight - box.top + 4, height: Math.min(wanted, above) },
    );
  };

  useEffect(() => {
    if (!open) return;
    const start = list.current?.querySelector<HTMLElement>("[aria-checked=true]") ?? list.current?.querySelector<HTMLElement>("button");
    start?.focus();
    const close = (event: Event) => {
      const target = event.target as Node;
      if (!list.current?.contains(target) && !trigger.current?.contains(target)) setAt(null);
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const dismiss = () => {
    trigger.current?.focus();
    setAt(null);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      dismiss();
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const buttons = [...list.current!.querySelectorAll("button")];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length].focus();
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        className={className}
        onClick={() => (open ? setAt(null) : show())}
      >
        {children}
      </button>
      {at &&
        createPortal(
          <div
            ref={list}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            style={{ left: at.left, top: at.top, bottom: at.bottom, width: WIDTH, maxHeight: at.height }}
            className="fixed z-50 animate-pop overflow-y-auto rounded-[10px] bg-raised p-1 shadow-pop"
          >
            {items.map((item, index) => (
              <button
                key={index}
                type="button"
                role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={item.checked}
                className={`flex h-7 w-full items-center gap-2 rounded-[6px] px-2 text-left outline-none hover:bg-hover focus:bg-hover ${
                  item.danger ? "hover:text-danger focus:text-danger" : ""
                }`}
                onClick={() => {
                  dismiss();
                  item.onSelect();
                }}
              >
                {item.icon && <span className="grid w-5 shrink-0 place-items-center">{item.icon}</span>}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.checked && <Check size={14} className="shrink-0" />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
