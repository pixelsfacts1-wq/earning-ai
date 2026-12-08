import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { SOURCE_COLOR, SOURCE_LABEL, avatarTone, initials, type AvatarTone, type BadgeTone, type Source } from "@/lib/kpi/model";
import { KpiIcon, type KpiIconName } from "./kpi-icon";

/** Figma "Badge" (6:57) tones. */
const BADGE: Record<BadgeTone, string> = {
  neutral: "bg-neutral-subtle text-neutral-fg",
  accent: "bg-accent-subtle text-accent-fg",
  success: "bg-success-subtle text-success-fg",
  warning: "bg-warning-subtle text-warning-fg",
  danger: "bg-danger-subtle text-danger-fg",
  sky: "bg-sky-subtle text-sky-fg",
  lime: "bg-lime text-on-lime",
  ink: "bg-ink text-on-ink",
};
export function Badge({ tone = "neutral", children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-label-sm", BADGE[tone], className)}>{children}</span>;
}

/** Figma "Avatar" (7:124). */
const AVATAR: Record<AvatarTone, string> = {
  sky: "bg-sky-subtle text-sky-fg",
  rose: "bg-danger-subtle text-danger-fg",
  lime: "bg-lime text-on-lime",
  sand: "bg-warning-subtle text-warning-fg",
  cobalt: "bg-accent-subtle text-accent-fg",
  ink: "bg-ink text-on-ink",
};
export function Avatar({ name, size = 32, tone, className }: { name: string; size?: 24 | 32 | 40 | 56; tone?: AvatarTone; className?: string }) {
  const text = size === 24 ? "text-[10px]" : size === 56 ? "text-h3" : "text-label-sm";
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className={cn("inline-flex shrink-0 select-none items-center justify-center rounded-full font-medium", text, AVATAR[tone ?? avatarTone(name)], className)}
    >
      {initials(name)}
    </span>
  );
}

export function Card({ children, className, as: As = "section", ...rest }: { children: ReactNode; className?: string; as?: "section" | "div" | "article"; "aria-labelledby"?: string }) {
  return (
    <As className={cn("flex min-w-0 flex-col gap-4 rounded-lg bg-surface p-5", className)} {...rest}>
      {children}
    </As>
  );
}

export function CardHead({ title, subtitle, id, children }: { title: string; subtitle?: string; id?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 id={id} className="text-h3 text-primary">
          {title}
        </h2>
        {subtitle ? <p className="text-body-sm text-secondary">{subtitle}</p> : null}
      </div>
      {children}
    </div>
  );
}

export function PageHeader({ crumb, title, subtitle, actions }: { crumb: string; title: string; subtitle: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="font-mono text-mono-sm uppercase text-accent-fg">{crumb}</p>
        <h1 className="text-h1 text-primary">{title}</h1>
        <p className="text-body text-secondary">{subtitle}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** Figma "KPI/*" stat tile. */
export function Stat({ label, value, delta, tone = "neutral", foot }: { label: string; value: string; delta?: string; tone?: BadgeTone; foot?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg bg-surface p-4">
      <p className="text-label-sm text-secondary">{label}</p>
      <p className="text-h1 text-primary tabular-nums">{value}</p>
      {delta ? (
        <div>
          <Badge tone={tone}>{delta}</Badge>
        </div>
      ) : null}
      {foot ? <p className="text-caption text-tertiary">{foot}</p> : null}
    </div>
  );
}

/** Figma KPI/SourceChip. */
export function SourceChip({ source, className }: { source: Source; className?: string }) {
  return (
    <span className={cn("inline-flex h-[22px] w-fit items-center gap-1.5 whitespace-nowrap rounded-full bg-subtle px-2 text-label-sm text-primary", className)}>
      <span className={cn("size-2 rounded-full", SOURCE_COLOR[source])} />
      {SOURCE_LABEL[source]}
    </span>
  );
}

/** Pill tabs (Figma "Tabs" in KPI frames). Links, so every tab is a real URL. */
export function PillTabs({ items, label }: { items: { href: string; label: string; count?: number; active: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="flex w-fit flex-wrap gap-0.5 rounded-full bg-subtle p-[3px]">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          scroll={false}
          aria-current={t.active ? "page" : undefined}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-label-sm outline-none transition-colors focus-visible:shadow-focus-ring",
            t.active ? "bg-surface text-primary shadow-soft" : "text-secondary hover:text-primary",
          )}
        >
          {t.label}
          {t.count !== undefined ? <span className={t.active ? "text-secondary" : "text-tertiary"}>{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

export function Bar({ value, max, color = "bg-series-1", className }: { value: number; max: number; color?: string; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-2xs bg-subtle", className)}>
      <div className={cn("h-full rounded-2xs", color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Empty({ icon = "info", title, children }: { icon?: KpiIconName; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-md bg-subtle px-6 py-10 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-surface text-secondary">
        <KpiIcon name={icon} />
      </span>
      <p className="text-label text-primary">{title}</p>
      {children ? <div className="max-w-sm text-body-sm text-secondary">{children}</div> : null}
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cn("border-0 border-t border-line", className)} />;
}

export function Alert({ tone = "danger", icon = "bell", title, children, actions }: { tone?: "danger" | "warning" | "success" | "accent"; icon?: KpiIconName; title: string; children?: ReactNode; actions?: ReactNode }) {
  const tones = {
    danger: ["bg-danger-subtle", "text-danger-fg"],
    warning: ["bg-warning-subtle", "text-warning-fg"],
    success: ["bg-success-subtle", "text-success-fg"],
    accent: ["bg-accent-subtle", "text-accent-fg"],
  }[tone];
  return (
    <div role="status" className={cn("flex flex-wrap items-center gap-3 rounded-md px-4 py-3", tones[0])}>
      <KpiIcon name={icon} className={tones[1]} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className={cn("text-label", tones[1])}>{title}</p>
        {children ? <div className="text-body-sm text-primary">{children}</div> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}
