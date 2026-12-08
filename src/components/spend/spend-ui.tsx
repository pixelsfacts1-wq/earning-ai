import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/app/avatar";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";
import type { Badge, BreakdownRowData, CallRowData, SplitItem, StatTileData } from "@/lib/spend/types";

/**
 * Figma "API Spend · local components" (86:26): StatTile, Meter, BreakdownHead/Row, LegendItem,
 * SplitBar, CallHead/CallRow, plus the card shell used by every Spend card. Server components.
 *
 * Tables use container queries: below the widths noted on each column they drop the least
 * important columns (Figma is drawn at 1120px), so nothing scrolls sideways down to 320px.
 */

export function Card({ children, className, id, labelledBy }: { children: ReactNode; className?: string; id?: string; labelledBy?: string }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={cn("@container flex min-w-0 flex-col rounded-md bg-surface px-4 pb-4", className)}>
      {children}
    </section>
  );
}

/** Card header: H3 title + caption (Figma "Header", 46px, py 12, gap 8). */
export function CardHeader({ id, title, caption, children, className }: { id: string; title: string; caption?: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 py-3", className)}>
      <h2 id={id} className="text-h3 whitespace-nowrap text-primary">
        {title}
      </h2>
      {caption ? <p className="min-w-0 text-caption text-tertiary">{caption}</p> : null}
      {children}
    </div>
  );
}

/** Spend/Meter (92:70): proportional bar, exact percent in code. */
export function Meter({ pct, color = "bg-ink", className, label }: { pct: number; color?: string; className?: string; label?: string }) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <div
      role={label ? "meter" : undefined}
      aria-label={label}
      aria-valuenow={label ? Math.round(pct) : undefined}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      className={cn("relative h-1.5 w-full shrink-0 overflow-clip rounded-full bg-subtle", className)}
    >
      <div className={cn("absolute inset-y-0 left-0 rounded-full", color)} style={{ width: `${w}%` }} />
    </div>
  );
}

/** Spend/StatTile (86:29). The whole tile links when `href` is set (Figma: Budget used). */
export function StatTile({ tile }: { tile: StatTileData }) {
  const inner = (
    <>
      <p className="w-full text-label-sm text-secondary">{tile.label}</p>
      <p className={cn("w-full text-metric-l break-words", tile.muted ? "text-tertiary" : "text-primary")}>{tile.value}</p>
      {tile.meter ? <Meter pct={tile.meter.pct} color={tile.meter.warn ? "bg-warning-fg" : "bg-ink"} /> : null}
      <p className={cn("w-full text-caption break-words", tile.metaTone === "warning" ? "text-warning-fg" : "text-secondary")}>{tile.meta}</p>
    </>
  );
  const cls = "flex min-w-0 flex-1 basis-[200px] flex-col items-start gap-2 self-stretch rounded-md bg-surface p-4 text-left";
  if (tile.href && tile.meter)
    return (
      <Link href={tile.href} className={cn(cls, "outline-none transition-colors duration-150 hover:bg-subtle focus-visible:shadow-focus-ring")}>
        {inner}
      </Link>
    );
  return <div className={cls}>{inner}</div>;
}

export function StatTiles({ tiles }: { tiles: StatTileData[] }) {
  return (
    <div className="grid grid-cols-4 gap-4 max-[1100px]:grid-cols-2 max-[480px]:grid-cols-1">
      {tiles.map((t) => (
        <StatTile key={t.label} tile={t} />
      ))}
    </div>
  );
}

export function SourceBadge({ kind }: { kind: Badge }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center justify-center rounded-full px-2.5 text-label-sm whitespace-nowrap",
        kind === "Reported" ? "bg-sky-subtle text-sky-fg" : "bg-neutral-subtle text-neutral-fg",
      )}
    >
      {kind}
    </span>
  );
}

export function Swatch({ color, size = 10 }: { color: string; size?: 8 | 10 }) {
  return <span aria-hidden className={cn("shrink-0", size === 10 ? "size-2.5 rounded-[3px]" : "size-2 rounded-[2px]")} style={{ background: color }} />;
}

/** Spend/LegendItem (86:79). */
export function LegendItem({ color, label, value }: { color: string; label: string; value?: string }) {
  return (
    <li className="flex items-center gap-1.5 whitespace-nowrap">
      <Swatch color={color} />
      <span className="text-body-sm text-secondary">{label}</span>
      {value ? <span className="text-label-sm text-primary">{value}</span> : null}
    </li>
  );
}

/* Column visibility by card width (container queries). */
const COL = {
  c3: "@max-[760px]:hidden",
  c4: "@max-[900px]:hidden",
  c5: "@max-[640px]:hidden",
  c7: "@max-[1000px]:hidden",
  bar: "@max-[560px]:hidden",
  share: "@max-[400px]:hidden",
};

/**
 * Spend/BreakdownHead + Spend/BreakdownRow as an accessible table (role="table" on divs, so the
 * whole row can be one link, as in Figma: "Whole row clicks through to the detail page").
 */
export function BreakdownTable({
  label,
  columns,
  rows,
  withSwatch = true,
  withAvatar = true,
  chevron = true,
  empty = "No spend in this range.",
}: {
  label: string;
  columns: readonly [string, string, string, string, string, string, string];
  rows: BreakdownRowData[];
  withSwatch?: boolean;
  withAvatar?: boolean;
  chevron?: boolean;
  empty?: string;
}) {
  return (
    <div role="table" aria-label={label} className="flex w-full min-w-0 flex-col">
      <div role="row" className="flex h-8 items-center gap-4 px-4 py-2 text-label-sm whitespace-nowrap text-tertiary max-sm:px-2">
        <span role="columnheader" className="min-w-0 flex-1">{columns[0]}</span>
        <span role="columnheader" className="w-24 shrink-0 text-right max-sm:w-20">{columns[1]}</span>
        <span role="columnheader" className={cn("w-40 shrink-0", "@max-[560px]:w-12 @max-[560px]:text-right", COL.share)}>{columns[2]}</span>
        <span role="columnheader" className={cn("w-24 shrink-0 text-right", COL.c3)}>{columns[3]}</span>
        <span role="columnheader" className={cn("w-30 shrink-0 text-right", COL.c4)}>{columns[4]}</span>
        <span role="columnheader" className={cn("w-18 shrink-0 text-right", COL.c5)}>{columns[5]}</span>
        <span role="columnheader" className={cn("w-26 shrink-0", COL.c7)}>{columns[6]}</span>
        {chevron ? <span aria-hidden className="h-4 w-5 shrink-0" /> : null}
      </div>
      {rows.length === 0 ? (
        <div role="row" className="border-t border-line px-4 py-4 text-body-sm text-secondary">
          <span role="cell">{empty}</span>
        </div>
      ) : null}
      {rows.map((r) => (
        <div
          key={r.key}
          role="row"
          aria-current={r.selected ? "true" : undefined}
          className={cn(
            "relative flex min-h-15 items-center gap-4 border-t border-line px-4 py-2.5 max-sm:gap-3 max-sm:px-2",
            r.selected && "bg-subtle",
            r.href && "transition-colors duration-150 hover:bg-subtle has-[a:focus-visible]:shadow-focus-ring",
          )}
        >
          <span role="cell" className="flex min-w-0 flex-1 items-center gap-3 overflow-clip">
            {withSwatch && r.swatch ? <Swatch color={r.swatch} /> : null}
            {withAvatar && r.avatar ? <Avatar name={pairName(r.avatar.initials)} tone={r.avatar.tone} className="@max-[480px]:hidden" /> : null}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
              {r.href ? (
                // Stretched link: the whole row is the click target, the name stays a real link.
                <Link href={r.href} scroll={!r.href.includes("#")} className="truncate text-label text-primary outline-none after:absolute after:inset-0 after:content-['']">
                  {r.name}
                </Link>
              ) : (
                <span className="truncate text-label text-primary">{r.name}</span>
              )}
              <span className="truncate text-caption text-tertiary">{r.sub}</span>
            </span>
          </span>
          <span role="cell" className="w-24 shrink-0 text-right text-label whitespace-nowrap text-primary max-sm:w-20">{r.spend}</span>
          <span role="cell" className={cn("flex w-40 shrink-0 items-center gap-2 @max-[560px]:w-12 @max-[560px]:justify-end", COL.share)}>
            <span className={cn("relative h-1.5 w-26 shrink-0 overflow-clip rounded-full bg-subtle", COL.bar)} aria-hidden>
              <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, r.sharePct)}%`, background: r.shareColor }} />
            </span>
            <span className="text-right text-caption whitespace-nowrap text-secondary">{r.sharePct.toFixed(1)}%</span>
          </span>
          <span role="cell" className={cn("w-24 shrink-0 text-right text-body-sm whitespace-nowrap text-secondary", COL.c3)}>{r.col3}</span>
          <span role="cell" className={cn("w-30 shrink-0 truncate text-right text-body-sm whitespace-nowrap text-secondary", COL.c4)}>{r.col4}</span>
          <span role="cell" className={cn("w-18 shrink-0 text-right text-body-sm whitespace-nowrap text-secondary", COL.c5)}>{r.col5}</span>
          <span role="cell" className={cn("flex h-6 w-26 shrink-0 items-center", COL.c7)}>{r.badge ? <SourceBadge kind={r.badge} /> : null}</span>
          {chevron ? <Icon name="spend/caret-right" size={20} /> : null}
        </div>
      ))}
    </div>
  );
}

/** Avatar derives initials from a name: pass the two letters as "A B". */
function pairName(initials: string) {
  return initials.length === 2 ? `${initials[0]} ${initials[1]}` : initials;
}

export function CardNote({ children }: { children: ReactNode }) {
  return <p className="border-t border-line px-4 pt-3 text-caption text-tertiary max-sm:px-2">{children}</p>;
}

/** Spend/CallHead + Spend/CallRow (86:92 / 86:105). */
export function CallLog({ label, col2, rows, empty = "No calls yet." }: { label: string; col2: string; rows: CallRowData[]; empty?: string }) {
  return (
    <div role="table" aria-label={label} className="flex w-full min-w-0 flex-col">
      <div role="row" className="flex h-8 items-center gap-4 px-4 py-2 text-label-sm whitespace-nowrap text-tertiary max-sm:px-2">
        <span role="columnheader" className="w-28 shrink-0">Time</span>
        <span role="columnheader" className="w-34 shrink-0 @max-[640px]:hidden">{col2}</span>
        <span role="columnheader" className="min-w-0 flex-1">Model / endpoint</span>
        <span role="columnheader" className="w-[150px] shrink-0 text-right @max-[860px]:hidden">Tokens / units</span>
        <span role="columnheader" className="w-20 shrink-0 text-right">Cost</span>
        <span role="columnheader" className="w-20 shrink-0 @max-[480px]:hidden">Status</span>
      </div>
      {rows.length === 0 ? (
        <div role="row" className="border-t border-line px-4 py-4 text-body-sm text-secondary">
          <span role="cell">{empty}</span>
        </div>
      ) : null}
      {rows.map((r) => (
        <div key={r.id} role="row" className="flex h-11 items-center gap-4 border-t border-line px-4 max-sm:gap-3 max-sm:px-2">
          <span role="cell" title={r.timeTitle} className="w-28 shrink-0 truncate font-mono text-mono-sm whitespace-nowrap text-secondary">{r.time}</span>
          <span role="cell" className="w-34 shrink-0 truncate text-body-sm whitespace-nowrap text-primary @max-[640px]:hidden">{r.col2}</span>
          <span role="cell" className="min-w-0 flex-1 truncate font-mono text-mono-sm whitespace-nowrap text-primary" title={r.model}>{r.model}</span>
          <span role="cell" className="w-[150px] shrink-0 truncate text-right text-body-sm whitespace-nowrap text-secondary @max-[860px]:hidden">{r.units}</span>
          <span role="cell" className="w-20 shrink-0 text-right text-label whitespace-nowrap text-primary">{r.cost}</span>
          <span role="cell" className="flex w-20 shrink-0 items-center @max-[480px]:hidden">
            {r.ok ? (
              <span className="inline-flex h-6 items-center gap-1 rounded-full bg-success-subtle px-2.5 text-label-sm text-success-fg">
                <Icon name="api/check-success" size={14} />
                OK
              </span>
            ) : (
              <span className="inline-flex h-6 items-center gap-1 rounded-full bg-danger-subtle px-2.5 text-label-sm whitespace-nowrap text-danger-fg">
                <Icon name="api/warning-danger" size={14} />
                {r.errorLabel ?? "Error"}
              </span>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Spend/SplitBar (86:83). */
export function SplitBar({ item }: { item: SplitItem }) {
  const name = item.href ? (
    <Link href={item.href} className="min-w-0 flex-1 truncate rounded-xs text-label text-primary outline-none hover:underline focus-visible:shadow-focus-ring">
      {item.name}
    </Link>
  ) : (
    <span className="min-w-0 flex-1 truncate text-label text-primary">{item.name}</span>
  );
  return (
    <li className="flex flex-col gap-2 border-t border-line py-3">
      <div className="flex min-w-0 items-center gap-2">
        <Swatch color={item.color} />
        {name}
        <span className="text-label whitespace-nowrap text-primary">{item.value}</span>
        <span className="text-right text-caption whitespace-nowrap text-tertiary">{item.pct.toFixed(1)}%</span>
      </div>
      <div aria-hidden className="relative h-2 w-full overflow-clip rounded-full bg-subtle">
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, item.pct)}%`, background: item.color }} />
      </div>
      <p className="text-caption text-tertiary">{item.caption}</p>
    </li>
  );
}

/** "API Integrations › Spend › OpenRouter" eyebrow (PageHeader eyebrow slot). */
export function Breadcrumb({ items }: { items: Array<{ label: string; href?: string }> }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center text-caption whitespace-pre text-tertiary">
        {items.map((it, i) => (
          <li key={it.label} className="flex items-center">
            {i > 0 ? <span aria-hidden>{"  ›  "}</span> : null}
            {it.href ? (
              <Link href={it.href} className="rounded-2xs outline-none hover:text-secondary hover:underline focus-visible:shadow-focus-ring">
                {it.label}
              </Link>
            ) : (
              <span aria-current="page">{it.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
