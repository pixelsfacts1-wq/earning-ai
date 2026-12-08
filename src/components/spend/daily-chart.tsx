"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/components/ui/cn";
import { niceAxis } from "@/lib/spend/model";
import type { ChartData } from "@/lib/spend/types";
import { dayLabel, rangeLabel, weekdayLabel } from "@/lib/spend/period";

/**
 * Figma "Card/Daily spend" (88:6027 overview, 90:7156 detail): stacked daily bars, legend with
 * period totals, budget pace line, shaded rest of the period, hover/focus tooltip and a
 * screen-reader table. Hand-rolled SVG (no chart library: nothing to load, nothing that needs
 * eval, so the strict CSP stays as it is).
 *
 * Geometry follows Figma: y labels in a 44px gutter, 3 grid intervals, bars ≈58% of the day slot
 * (20px at 1120px wide), 2px gaps between stacked segments, 4px rounded top on the top segment.
 */

const USD2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Variant = "wide" | "compact";
const GEO: Record<Variant, { width: number; plotH: number; height: number; maxBar: number }> = {
  wide: { width: 1120, plotH: 232, height: 260, maxBar: 20 },
  compact: { width: 704, plotH: 212, height: 240, maxBar: 13 },
};
const GUTTER = 44;

function axisLabel(v: number, step: number): string {
  if (step >= 1) return `$${Math.round(v).toLocaleString("en-US")}`;
  const d = step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  return `$${v.toFixed(d)}`;
}

export function DailySpendCard({
  title = "Daily spend",
  charts,
  variant,
  className,
}: {
  title?: string;
  /** One chart, or By API + By app (overview toggle). */
  charts: { api?: ChartData; app?: ChartData };
  variant: Variant;
  className?: string;
}) {
  const both = Boolean(charts.api && charts.app);
  const [mode, setMode] = useState<"api" | "app">(charts.api ? "api" : "app");
  const chart = (mode === "api" ? charts.api : charts.app) ?? charts.api ?? charts.app!;
  const headingId = useId();
  const last = chart.todayIndex >= 0 ? chart.todayIndex : chart.days.length - 1;
  const range = chart.days.length ? rangeLabel(new Date(`${chart.days[0]}T00:00:00Z`), new Date(`${chart.days[last]}T00:00:00Z`)) : "";
  const caption = `${range} · stacked by ${chart.stackedBy}`;

  return (
    <section aria-labelledby={headingId} className={cn("flex min-w-0 flex-col rounded-md bg-surface px-4 pb-4", className)}>
      <div className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2 py-3", both && "min-h-[124px]")}>
        <h2 id={headingId} className="text-h3 whitespace-nowrap text-primary">
          {title}
        </h2>
        <p className="text-caption text-tertiary">{caption}</p>
        {both ? (
          <>
            <div aria-hidden className="min-w-0 flex-1" />
            <div role="group" aria-label="Stack bars by" className="flex shrink-0 items-start gap-0.5 rounded-full bg-surface p-1">
              {(["api", "app"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                  className={cn(
                    "flex h-9 cursor-pointer items-center justify-center rounded-full px-4 text-label whitespace-nowrap outline-none transition-colors duration-150 focus-visible:shadow-focus-ring",
                    mode === m ? "bg-ink text-on-ink" : "text-secondary hover:bg-hover hover:text-primary",
                  )}
                >
                  {m === "api" ? "By API" : "By app"}
                </button>
              ))}
            </div>
          </>
        ) : null}
      </div>
      {chart.series.length > 0 ? (
        <ul aria-label="Legend" className="flex min-h-[18px] flex-wrap items-center gap-x-5 gap-y-2">
          {chart.series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5 whitespace-nowrap">
              <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} />
              <span className="text-body-sm text-secondary">{s.label}</span>
              <span className="text-label-sm text-primary">{USD2.format(s.total)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="min-h-[18px] text-body-sm text-secondary">No spend in this range yet.</p>
      )}
      <div aria-hidden className="h-4" />
      <StackedBars chart={chart} variant={variant} />
    </section>
  );
}

function StackedBars({ chart, variant }: { chart: ChartData; variant: Variant }) {
  const geo = GEO[variant];
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(geo.width);
  const [hover, setHover] = useState<{ chart: ChartData; i: number } | null>(null);
  // The hovered day belongs to one dataset; switching By API / By app clears it.
  const active = hover && hover.chart === chart ? hover.i : null;
  const setActive = (i: number | null) => setHover(i === null ? null : { chart, i });
  const tableId = useId();
  const descId = useId();

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWidth(Math.max(240, Math.round(el.clientWidth)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = chart.days.length;
  const plotW = Math.max(1, width - GUTTER);
  const pitch = n > 0 ? plotW / n : plotW;
  const bar = Math.max(2, Math.min(geo.maxBar, Math.round(pitch * 0.58)));
  const totals = useMemo(() => chart.values.map((d) => d.reduce((s, v) => s + v, 0)), [chart.values]);
  const maxVal = Math.max(0, ...totals, chart.pace ?? 0);
  const { step, top } = niceAxis(maxVal);
  const plotH = geo.plotH;
  const y = (v: number) => plotH - (v / top) * plotH;
  const lastDataIndex = chart.todayIndex >= 0 ? chart.todayIndex : n - 1;
  const hasData = (i: number) => i <= lastDataIndex;

  // x ticks: every 7th day from the start (every 3rd / every day for short ranges), plus "today".
  // Labels that would collide (narrow widths) are dropped; "today" always wins.
  const every = n <= 10 ? 1 : n <= 21 ? 3 : 7;
  const cand: Array<{ i: number; today: boolean }> = [];
  for (let i = 0; i < n; i += every) cand.push({ i, today: i === chart.todayIndex });
  if (chart.todayIndex >= 0 && !cand.some((t) => t.i === chart.todayIndex)) cand.push({ i: chart.todayIndex, today: true });
  const labelW = (t: { today: boolean }) => (t.today ? 86 : 44);
  const ticks: Array<{ i: number; today: boolean }> = [];
  for (const t of [...cand].sort((a, b) => Number(b.today) - Number(a.today) || a.i - b.i)) {
    const cx = GUTTER + t.i * pitch + pitch / 2;
    if (ticks.every((k) => Math.abs(GUTTER + k.i * pitch + pitch / 2 - cx) >= (labelW(k) + labelW(t)) / 2 + 6)) ticks.push(t);
  }
  ticks.sort((a, b) => a.i - b.i);

  function indexAt(clientX: number): number | null {
    const el = wrapRef.current;
    if (!el || n === 0) return null;
    const x = clientX - el.getBoundingClientRect().left - GUTTER;
    if (x < 0) return null;
    const i = Math.floor(x / pitch);
    return i >= 0 && i < n && hasData(i) ? i : null;
  }
  function onMove(e: PointerEvent<HTMLDivElement>) {
    setActive(indexAt(e.clientX));
  }
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (n === 0) return;
    let next = active;
    if (e.key === "ArrowRight") next = active === null ? 0 : Math.min(lastDataIndex, active + 1);
    else if (e.key === "ArrowLeft") next = active === null ? lastDataIndex : Math.max(0, active - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = lastDataIndex;
    else if (e.key === "Escape") next = null;
    else return;
    e.preventDefault();
    setActive(next);
  }

  const restX = chart.todayIndex >= 0 ? GUTTER + (chart.todayIndex + 1) * pitch : null;
  const paceY = chart.pace !== null ? Math.round(y(chart.pace)) : null;
  const tipLeft = active !== null ? GUTTER + (active + 1) * pitch + 8 : 0;
  const tipFlip = tipLeft + 208 > width;
  const totalSpend = totals.reduce((s, v) => s + v, 0);
  const restText = chart.restLabel ? (variant === "wide" ? `${chart.restLabel} — no spend yet` : chart.restLabel) : null;

  return (
    <div className="relative w-full min-w-0">
      <div
        ref={wrapRef}
        role="img"
        tabIndex={0}
        aria-label={`Daily spend chart, stacked by ${chart.stackedBy}. Total ${USD2.format(totalSpend)}. Use the arrow keys to read each day.`}
        aria-describedby={descId}
        onPointerMove={onMove}
        onPointerLeave={() => setActive(null)}
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
        className="relative w-full rounded-xs outline-none focus-visible:shadow-focus-ring"
        style={{ height: geo.height }}
      >
        <svg width={width} height={geo.height} viewBox={`0 0 ${width} ${geo.height}`} className="block overflow-visible" aria-hidden focusable="false">
          {restX !== null && restX < width - 1 ? (
            <g>
              <rect x={restX} y={0} width={width - restX} height={plotH} rx={6} className="fill-subtle" opacity={0.6} />
              {restText && width - restX > 90 ? (
                <text x={restX + 12} y={20} className="fill-tertiary text-caption">
                  {restText}
                </text>
              ) : null}
            </g>
          ) : null}
          {active !== null ? <rect x={GUTTER + active * pitch + 2} y={0} width={Math.max(1, pitch - 4)} height={plotH} rx={4} className="fill-subtle" /> : null}
          {[0, 1, 2, 3].map((k) => {
            const gy = k === 0 ? plotH - 1 : Math.round(plotH - (k * plotH) / 3);
            const ly = k === 0 ? plotH - 8 : Math.max(0, gy - 8);
            return (
              <g key={k}>
                <rect x={GUTTER} y={gy} width={plotW} height={1} className="fill-line" />
                <text x={36} y={ly + 12} textAnchor="end" className="fill-tertiary text-caption">
                  {axisLabel(k * step, step)}
                </text>
              </g>
            );
          })}
          {chart.values.map((day, i) => {
            if (!hasData(i)) return null;
            const x = GUTTER + i * pitch + (pitch - bar) / 2;
            let base = plotH;
            const segs = day.map((v, si) => ({ v, si })).filter((s) => s.v > 0);
            return (
              <g key={chart.days[i]}>
                {segs.map((s, k) => {
                  const h = Math.max(1, (s.v / top) * plotH - (k > 0 ? 2 : 0));
                  const yTop = base - h - (k > 0 ? 2 : 0);
                  const isTop = k === segs.length - 1;
                  base = yTop;
                  const color = chart.series[s.si]?.color ?? "var(--color-series-other)";
                  return isTop ? (
                    <path key={s.si} d={topRounded(x, yTop, bar, h, Math.min(4, h, bar / 2))} style={{ fill: color }} />
                  ) : (
                    <rect key={s.si} x={x} y={yTop} width={bar} height={h} style={{ fill: color }} />
                  );
                })}
              </g>
            );
          })}
          {paceY !== null && paceY >= 0 ? (
            <g>
              <line x1={GUTTER} x2={width} y1={paceY} y2={paceY} strokeWidth={1.5} strokeDasharray="5.98 3.98" className="stroke-pace" />
              <foreignObject x={width - 174} y={paceY - 24} width={170} height={20}>
                <div className="flex h-5 justify-end">
                  <span className="rounded-full bg-surface px-2 py-0.5 text-label-sm whitespace-nowrap text-secondary">Budget pace · {USD2.format(chart.pace!)} / day</span>
                </div>
              </foreignObject>
            </g>
          ) : null}
          {ticks.map((t) => {
            const cx = GUTTER + t.i * pitch + pitch / 2;
            const label = `${dayLabel(new Date(`${chart.days[t.i]}T00:00:00Z`))}${t.today ? " · today" : ""}`;
            const anchor = t.i === 0 ? "start" : cx > width - 40 ? "end" : "middle";
            return (
              <text key={t.i} x={t.i === 0 ? GUTTER : anchor === "end" ? width : cx} y={plotH + 8 + 12} textAnchor={anchor} className={cn("text-caption", t.today ? "fill-primary" : "fill-tertiary")}>
                {label}
              </text>
            );
          })}
        </svg>
        {active !== null ? (
          <div
            aria-hidden
            className="pointer-events-none absolute top-2 z-10 flex w-[208px] flex-col gap-1.5 overflow-clip rounded-sm border border-line bg-surface p-3 shadow-float"
            style={{ left: tipFlip ? Math.max(0, GUTTER + active * pitch + 2 - 10 - 208) : tipLeft }}
          >
            <p className="text-label-sm text-primary">{weekdayLabel(new Date(`${chart.days[active]}T00:00:00Z`))}</p>
            {chart.series.map((s, si) => (
              <div key={s.key} className="flex w-full items-center gap-2">
                <span className="size-2 shrink-0 rounded-[2px]" style={{ background: s.color }} />
                <span className="min-w-0 flex-1 truncate text-caption text-secondary">{s.label}</span>
                <span className="text-label-sm whitespace-nowrap text-primary">{USD2.format(chart.values[active][si] ?? 0)}</span>
              </div>
            ))}
            <div className="flex w-full items-start gap-2 border-t border-line pt-1.5 text-label-sm">
              <span className="min-w-0 flex-1 text-secondary">Total</span>
              <span className="whitespace-nowrap text-primary">{USD2.format(totals[active] ?? 0)}</span>
            </div>
          </div>
        ) : null}
      </div>
      <p id={descId} className="sr-only">
        The table after this chart lists the same numbers.
      </p>
      <table id={tableId} className="sr-only">
        <caption>Daily spend by {chart.stackedBy} (USD)</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {chart.series.map((s) => (
              <th key={s.key} scope="col">
                {s.label}
              </th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {chart.values.map((day, i) =>
            hasData(i) ? (
              <tr key={chart.days[i]}>
                <th scope="row">{weekdayLabel(new Date(`${chart.days[i]}T00:00:00Z`))}</th>
                {day.map((v, si) => (
                  <td key={si}>{USD2.format(v)}</td>
                ))}
                <td>{USD2.format(totals[i])}</td>
              </tr>
            ) : null,
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Rect with rounded top corners only (data end), square at the baseline side. */
function topRounded(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, r);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
