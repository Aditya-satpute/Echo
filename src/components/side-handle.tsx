"use client";

import { saveSideWidth, setSideWidth, SIDE, useSideWidth } from "@/lib/side-width";

/** The sidebar's right edge. Drag it, use the arrow keys, or double-click to go back to the usual width. */
export function SideHandle(props: { resizing: boolean; setResizing: (resizing: boolean) => void }) {
  const { resizing, setResizing } = props;
  const width = useSideWidth();
  const change = (next: number) => {
    setSideWidth(next);
    saveSideWidth();
  };

  return (
    <div className="relative z-20 hidden w-0 shrink-0 md:block">
      <div
        role="separator"
        aria-label="Resize sidebar"
        aria-orientation="vertical"
        aria-valuemin={SIDE.min}
        aria-valuemax={SIDE.max}
        aria-valuenow={width}
        tabIndex={0}
        title="Drag to resize. Double-click to reset."
        className="group/edge absolute inset-y-0 -left-1 w-2 cursor-col-resize touch-none outline-none"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          setResizing(true);
        }}
        onPointerMove={(event) => resizing && setSideWidth(event.clientX)}
        onLostPointerCapture={() => {
          setResizing(false);
          saveSideWidth();
        }}
        onDoubleClick={() => change(SIDE.usual)}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") change(width - 16);
          if (event.key === "ArrowRight") change(width + 16);
        }}
      >
        <span
          className={`absolute inset-y-0 left-[2px] w-[3px] transition-colors duration-200 group-hover/edge:bg-press group-focus-visible/edge:bg-primary ${
            resizing ? "bg-press" : ""
          }`}
        />
      </div>
    </div>
  );
}
