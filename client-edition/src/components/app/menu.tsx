"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";

/**
 * Dropdown panel from the Figma Topbar open state (39:2546 > 416:226): white panel, 194px wide,
 * 10px padding, 7px between items, Heading/H3 items. Anchored under the 64px topbar, right
 * aligned to its trigger. Below 640px the trigger wrappers are `static`, so panels span the
 * full topbar width instead (the topbar root is `relative`). The Figma panel has no shadow/border; shadow/float is added so the
 * panel stays visible over the white tool cards.
 */
export const panelClass =
  "absolute top-[calc(100%+9.5px)] right-0 z-30 flex flex-col gap-1.75 rounded-xs bg-surface p-2.5 shadow-float max-sm:right-0 max-sm:left-0 max-sm:w-auto";

/** Wrapper around a trigger + its panel: full topbar height, anchor on >=640px. */
export const anchorClass = "flex h-16 items-center sm:relative";

/** One row in a dropdown panel (Heading/H3, text/primary). */
export const menuItemClass =
  "-mx-1.5 flex w-[calc(100%+12px)] cursor-pointer items-center gap-2 rounded-2xs px-1.5 text-left text-h3 text-primary outline-none hover:bg-hover focus:bg-hover focus-visible:shadow-focus-ring max-sm:py-1.5";

/**
 * role="menu" panel with roving focus (Arrow keys, Home/End). The first item is focused when
 * the menu opens, per the WAI-ARIA menu button pattern.
 */
export function MenuPanel({
  id,
  label,
  className,
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, []);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (e.key === "ArrowDown") next = (i + 1) % items.length;
    else if (e.key === "ArrowUp") next = (i - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    if (next === null) return;
    e.preventDefault();
    items[next].focus();
  }

  return (
    <div
      ref={ref}
      id={id}
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(panelClass, className)}
    >
      {children}
    </div>
  );
}
