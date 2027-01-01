"use client";

import { useEffect, useRef } from "react";

const ACTION_WIDTH = 74;
const ACTIONS_WIDTH = ACTION_WIDTH * 2;

const SNAP = "transform 380ms cubic-bezier(0.32, 0.72, 0, 1)";

/**
 * A row that slides left to show Edit and Delete, like iOS Mail. Plain pointer
 * events: the browser keeps vertical scrolling (touch-action: pan-y) and the
 * row follows the finger once the move is clearly sideways.
 */
export default function SwipeRow({
  label,
  open,
  onOpenChange,
  onSelect,
  onEdit,
  onDelete,
  children,
}: {
  /** Read out for the row's main button, e.g. "NVIDIA. Open details". */
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
  children: React.ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  // The buttons behind the row stay hidden while it rests, or their colour
  // shows through the row's anti-aliased rounded corners.
  const actionsRef = useRef<HTMLDivElement | null>(null);
  const gesture = useRef<{ id: number; x: number; y: number; t: number; base: number; axis: "x" | "y" | null; last: number; lastT: number } | null>(null);
  const suppressClick = useRef(false);

  const place = (offset: number, animated: boolean) => {
    const row = rowRef.current;
    if (!row) return;
    const wasMoved = Boolean(row.style.transform);
    row.style.transition = animated ? SNAP : "none";
    row.style.transform = offset ? `translate3d(${offset}px, 0, 0)` : "";
    const actions = actionsRef.current;
    if (!actions) return;
    if (offset < 0) {
      actions.style.visibility = "visible";
    } else if (!animated || !wasMoved) {
      actions.style.visibility = "hidden";
    } else {
      row.addEventListener(
        "transitionend",
        () => {
          if (!row.style.transform) actions.style.visibility = "hidden";
        },
        { once: true }
      );
    }
  };

  // Follow the open state the list decides, e.g. closing when another row opens.
  useEffect(() => {
    if (!gesture.current) place(open ? -ACTIONS_WIDTH : 0, true);
  }, [open]);

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    gesture.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      t: event.timeStamp,
      base: open ? -ACTIONS_WIDTH : 0,
      axis: null,
      last: event.clientX,
      lastT: event.timeStamp,
    };
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (!g.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (g.axis === "x") rowRef.current?.setPointerCapture(event.pointerId);
    }
    if (g.axis !== "x") return;
    let offset = g.base + dx;
    // Rubber-band past either end.
    if (offset > 0) offset = offset * 0.2;
    if (offset < -ACTIONS_WIDTH) offset = -ACTIONS_WIDTH + (offset + ACTIONS_WIDTH) * 0.2;
    place(offset, false);
    g.last = event.clientX;
    g.lastT = event.timeStamp;
  };

  const finish = (event: React.PointerEvent) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    gesture.current = null;
    if (g.axis !== "x") return;
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 0);
    const dx = event.clientX - g.x;
    const velocity = (event.clientX - g.last) / Math.max(1, event.timeStamp - g.lastT); // px per ms
    const position = g.base + dx;
    const next = velocity < -0.4 ? true : velocity > 0.4 ? false : position < -ACTIONS_WIDTH / 2;
    place(next ? -ACTIONS_WIDTH : 0, true);
    if (next !== open) onOpenChange(next);
  };

  return (
    <div className="relative overflow-hidden">
      <div
        ref={actionsRef}
        className="absolute inset-y-0 right-0 flex"
        style={{ width: ACTIONS_WIDTH }}
        aria-hidden={!open}
      >
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          onClick={onEdit}
          className="h-full text-[15px] font-semibold text-white"
          style={{ width: ACTION_WIDTH, background: "#6a5ae0" }}
        >
          Edit
        </button>
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          onClick={onDelete}
          className="h-full text-[15px] font-semibold text-white"
          style={{ width: ACTION_WIDTH, background: "#c62f2f" }}
        >
          Delete
        </button>
      </div>
      <div
        ref={rowRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={(event) => {
          const g = gesture.current;
          if (g && g.id === event.pointerId) {
            gesture.current = null;
            place(open ? -ACTIONS_WIDTH : 0, true);
          }
        }}
        className="relative touch-pan-y bg-bg-card will-change-transform"
      >
        <button
          type="button"
          onClick={() => {
            if (suppressClick.current) return;
            if (open) {
              onOpenChange(false);
              return;
            }
            onSelect();
          }}
          className="app-press flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left"
          aria-label={label}
        >
          {children}
        </button>
      </div>
    </div>
  );
}
