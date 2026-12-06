"use client";

import { useRef } from "react";

/** Drag handle on a panel edge. `side` is the edge it sits on. */
export function ResizeHandle({
  side,
  width,
  defaultWidth,
  onResize,
  label,
}: {
  side: "left" | "right";
  width: number;
  defaultWidth: number;
  onResize: (w: number) => void;
  label: string;
}) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const dir = side === "left" ? -1 : 1; // dragging toward the panel's outside edge widens it
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") onResize(width - 16 * dir);
        if (e.key === "ArrowRight") onResize(width + 16 * dir);
      }}
      onPointerDown={(e) => {
        start.current = { x: e.clientX, w: width };
        e.currentTarget.setPointerCapture(e.pointerId);
        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";
      }}
      onPointerMove={(e) => start.current && onResize(start.current.w + (e.clientX - start.current.x) * dir)}
      onPointerUp={() => {
        start.current = null;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }}
      onDoubleClick={() => onResize(defaultWidth)}
      title="Drag to resize · double-click to reset"
      className={`absolute inset-y-0 z-20 w-1.5 cursor-col-resize transition-colors hover:bg-ring/40 focus-visible:bg-ring/50 focus-visible:outline-none ${
        side === "left" ? "-left-0.75" : "-right-0.75"
      }`}
    />
  );
}
