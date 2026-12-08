"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/components/ui/cn";
import type { AccessStatus } from "@/lib/auth/types";
import { REQUESTS_PANEL_ID, STATUS_TABS, tabHref, tabId } from "./tabs-config";

/**
 * Figma "Status tabs" (9:986): white pill track, 4px padding, 2px gap; Tab = 36px pill,
 * Label/Default + Label/Small count; active = ink pill.
 * WAI-ARIA tabs with automatic activation: each tab is a link to ?status=, so the filter is
 * linkable and works without JS. Arrow keys / Home / End move between tabs; one tab stop.
 */
export function StatusTabs({ active, counts }: { active: AccessStatus; counts: Record<AccessStatus, number> }) {
  const router = useRouter();
  const listRef = useRef<HTMLDivElement>(null);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = STATUS_TABS.findIndex((t) => t.status === active);
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (i + 1) % STATUS_TABS.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + STATUS_TABS.length) % STATUS_TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = STATUS_TABS.length - 1;
    if (next === null) return;
    e.preventDefault();
    const target = STATUS_TABS[next].status;
    listRef.current?.querySelector<HTMLElement>(`#${tabId(target)}`)?.focus();
    router.replace(tabHref(target), { scroll: false });
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="Requests by status"
      onKeyDown={onKeyDown}
      className="flex max-w-full shrink-0 items-start gap-0.5 self-start overflow-x-auto rounded-full bg-surface p-1 whitespace-nowrap [scrollbar-width:none] max-sm:self-stretch"
    >
      {STATUS_TABS.map(({ status, label }) => {
        const selected = status === active;
        return (
          <Link
            key={status}
            id={tabId(status)}
            href={tabHref(status)}
            scroll={false}
            role="tab"
            aria-selected={selected}
            aria-controls={REQUESTS_PANEL_ID}
            tabIndex={selected ? 0 : -1}
            className={cn(
              "flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-label max-sm:flex-1 max-sm:gap-1 max-sm:px-2.5 outline-none transition-colors duration-150 focus-visible:shadow-focus-ring",
              selected ? "bg-ink text-on-ink" : "text-secondary hover:bg-hover hover:text-primary",
            )}
          >
            {label}
            <span className={cn("text-label-sm", selected ? "text-on-ink-muted" : "text-tertiary")}>
              {counts[status]}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
