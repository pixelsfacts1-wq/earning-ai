"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { usePopover } from "@/components/app/use-popover";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";
import type { RangeData } from "@/lib/spend/types";

/**
 * Figma "Period" (88:5978): This month / Last 30 days / Custom pill selector + date chip.
 * Each preset is a link (linkable, works without JS). "Custom" opens a small date-range form
 * (not drawn in Figma; kept in the same chip/field style): two native date inputs, GET submit,
 * so it is keyboard- and screen-reader-friendly by construction.
 */
export function PeriodBar({ range, basePath, keep = {}, chipOnly = false }: { range: RangeData; basePath: string; keep?: Record<string, string>; chipOnly?: boolean }) {
  const { open, setOpen, rootRef, triggerRef, onBlur } = usePopover();
  const panelId = useId();
  const fromId = useId();
  const toId = useId();
  const firstRef = useRef<HTMLInputElement>(null);
  const [from, setFrom] = useState(range.fromIso);
  const [to, setTo] = useState(range.toIso);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) firstRef.current?.focus();
  }, [open]);

  const href = (q: string) => {
    const p = new URLSearchParams(keep);
    for (const [k, v] of new URLSearchParams(q)) p.set(k, v);
    const s = p.toString();
    return s ? `${basePath}?${s}` : basePath;
  };

  const chip = (
    <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-label-sm whitespace-nowrap text-primary">
      <Icon name="spend/calendar-blank" size={14} />
      <span className="sr-only">Showing </span>
      {range.chipLabel}
    </span>
  );
  if (chipOnly) return chip;

  const tabs: Array<{ kind: RangeData["kind"]; label: string; q: string }> = [
    { kind: "month", label: "This month", q: "" },
    { kind: "30d", label: "Last 30 days", q: "period=30d" },
  ];
  const tabCls = (on: boolean) =>
    cn(
      "flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-full px-4 text-label whitespace-nowrap outline-none transition-colors duration-150 focus-visible:shadow-focus-ring max-[400px]:px-2.5",
      on ? "bg-ink text-on-ink" : "text-secondary hover:bg-hover hover:text-primary",
    );

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div ref={rootRef} onBlur={onBlur} className="relative">
        <nav aria-label="Time period" className="flex items-start gap-0.5 rounded-full bg-surface p-1">
          {tabs.map((t) => (
            <Link key={t.kind} href={href(t.q)} scroll={false} aria-current={range.kind === t.kind ? "page" : undefined} className={tabCls(range.kind === t.kind)}>
              {t.label}
            </Link>
          ))}
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            aria-current={range.kind === "custom" ? "page" : undefined}
            onClick={() => setOpen(!open)}
            className={tabCls(range.kind === "custom")}
          >
            Custom
          </button>
        </nav>
        {open ? (
          <form
            id={panelId}
            role="dialog"
            aria-label="Custom date range"
            method="get"
            action={basePath}
            onSubmit={(e) => {
              if (!from || !to) {
                e.preventDefault();
                setErr("Pick both dates.");
              } else if (from > to) {
                e.preventDefault();
                setErr("The start date must be on or before the end date.");
              }
            }}
            className="absolute top-[calc(100%+8px)] right-0 z-30 flex w-[300px] max-w-[calc(100vw-32px)] flex-col gap-3 rounded-md border border-line bg-surface p-4 shadow-float max-sm:left-0 max-sm:right-auto"
          >
            {Object.entries(keep).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <input type="hidden" name="period" value="custom" />
            <p className="text-h3 text-primary">Custom range</p>
            <div className="flex gap-3">
              <label htmlFor={fromId} className="flex min-w-0 flex-1 flex-col gap-1.5 text-label-sm text-secondary">
                From
                <input
                  ref={firstRef}
                  id={fromId}
                  name="from"
                  type="date"
                  required
                  max={range.maxIso}
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="h-10 w-full rounded-sm border border-line-strong bg-surface px-2.5 text-body text-primary outline-none focus:border-accent focus:shadow-focus-accent"
                />
              </label>
              <label htmlFor={toId} className="flex min-w-0 flex-1 flex-col gap-1.5 text-label-sm text-secondary">
                To
                <input
                  id={toId}
                  name="to"
                  type="date"
                  required
                  max={range.maxIso}
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="h-10 w-full rounded-sm border border-line-strong bg-surface px-2.5 text-body text-primary outline-none focus:border-accent focus:shadow-focus-accent"
                />
              </label>
            </div>
            <p className={cn("text-caption", err ? "text-danger-fg" : "text-tertiary")} role={err ? "alert" : undefined}>
              {err ?? "Up to 92 days, in UTC."}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="flex h-8 cursor-pointer items-center rounded-full px-3 text-label-sm text-secondary outline-none hover:bg-hover hover:text-primary focus-visible:shadow-focus-ring">
                Cancel
              </button>
              <button type="submit" className="flex h-8 cursor-pointer items-center rounded-full bg-ink px-3 text-label-sm text-on-ink outline-none hover:bg-ink-raised focus-visible:shadow-focus-ring">
                Apply
              </button>
            </div>
          </form>
        ) : null}
      </div>
      {chip}
    </div>
  );
}
