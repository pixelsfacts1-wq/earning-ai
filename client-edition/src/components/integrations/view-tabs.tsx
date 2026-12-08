"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/components/ui/cn";

import { VIEW_PANEL_ID, viewTabId, type IntegrationsView } from "./view-tabs-config";

export { VIEW_PANEL_ID, viewTabId, type IntegrationsView };

const TABS: { view: IntegrationsView; label: string; href: string }[] = [
  { view: "integrations", label: "Integrations", href: "/admin/integrations" },
  { view: "spend", label: "Spend", href: "/admin/integrations?view=spend" },
];


/**
 * Figma "View tabs" (67:1910): same pill track as the Access-requests tabs. Each tab is a link
 * (works without JS); Arrow keys / Home / End move between them.
 */
export function ViewTabs({ active, count }: { active: IntegrationsView; count: number }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = TABS.findIndex((t) => t.view === active);
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (i + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    if (next === null) return;
    e.preventDefault();
    ref.current?.querySelector<HTMLElement>(`#${viewTabId(TABS[next].view)}`)?.focus();
    router.replace(TABS[next].href, { scroll: false });
  }

  return (
    <div
      ref={ref}
      role="tablist"
      aria-label="API Integrations views"
      onKeyDown={onKeyDown}
      className="flex shrink-0 items-start gap-0.5 rounded-full bg-surface p-1 whitespace-nowrap"
    >
      {TABS.map(({ view, label, href }) => {
        const selected = view === active;
        return (
          <Link
            key={view}
            id={viewTabId(view)}
            href={href}
            scroll={false}
            role="tab"
            aria-selected={selected}
            aria-controls={VIEW_PANEL_ID}
            tabIndex={selected ? 0 : -1}
            className={cn(
              "flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-label outline-none transition-colors duration-150 focus-visible:shadow-focus-ring",
              selected ? "bg-ink text-on-ink" : "text-secondary hover:bg-hover hover:text-primary",
            )}
          >
            {label}
            {view === "integrations" ? (
              <span className={cn("text-label-sm", selected ? "text-on-ink-muted" : "text-tertiary")}>{count}</span>
            ) : null}
          </Link>
        );
      })}
    </div>
  );
}
