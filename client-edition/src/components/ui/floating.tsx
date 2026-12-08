"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";

/**
 * Dropdowns that are never cut off. The panel is rendered with `position: fixed` in a portal
 * (document.body, or the open <dialog> so it stays in the top layer), placed next to its trigger,
 * flipped above it when there is not enough room below, kept 8px inside the viewport and given a
 * max-height that fits. It follows the trigger on scroll and resize.
 */
export type Placement = "bottom-start" | "bottom-end" | "top-start" | "top-end";

const GAP = 8;

/** Open state + outside-click / Escape handling that also counts clicks inside the portaled panel. */
export function useFloatingMenu<T extends HTMLElement = HTMLElement>() {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<T>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (anchorRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation(); // do not also close a surrounding <dialog>
      setOpen(false);
      anchorRef.current?.querySelector<HTMLElement>("button")?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  return { open, setOpen, close, anchorRef, panelRef };
}

export function FloatingPanel({
  anchorRef,
  panelRef,
  placement = "bottom-end",
  className,
  style,
  children,
  ...rest
}: {
  anchorRef: RefObject<HTMLElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  placement?: Placement;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "style" | "className" | "children">) {
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);

  const place = useCallback(() => {
    const a = anchorRef.current;
    const p = panelRef.current;
    if (!a || !p) return;
    const r = a.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = p.offsetWidth;
    const h = p.scrollHeight;
    const below = vh - r.bottom - GAP * 2;
    const above = r.top - GAP * 2;
    const wantTop = placement.startsWith("top");
    const up = wantTop ? !(above < h && below > above) : below < h && above > below;
    const room = Math.max(120, up ? above : below);
    const height = Math.min(h, room);
    const top = up ? r.top - GAP - height : r.bottom + GAP;
    let left = placement.endsWith("end") ? r.right - w : r.left;
    left = Math.min(Math.max(GAP, left), vw - w - GAP);
    setPos({ top, left, maxHeight: room });
  }, [anchorRef, panelRef, placement]);

  useLayoutEffect(() => {
    setHost(anchorRef.current?.closest("dialog") ?? document.body);
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!host) return;
    place();
    const onMove = () => place();
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    const ro = new ResizeObserver(onMove);
    if (panelRef.current) ro.observe(panelRef.current);
    return () => {
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
      ro.disconnect();
    };
  }, [host, place, panelRef]);

  if (!host) return null;
  return createPortal(
    <div
      ref={panelRef}
      {...rest}
      style={{ ...style, position: "fixed", top: pos?.top ?? 0, left: pos?.left ?? 0, maxHeight: pos?.maxHeight, visibility: pos ? "visible" : "hidden" }}
      className={cn("z-[60] overflow-y-auto border border-line bg-surface text-primary shadow-float", className)}
    >
      {children}
    </div>,
    host,
  );
}
