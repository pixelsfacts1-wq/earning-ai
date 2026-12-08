import type { ReactNode } from "react";
import { Avatar, type AvatarTone } from "@/components/app/avatar";
import { cn } from "@/components/ui/cn";
import { Icon, type IconName } from "@/components/ui/icon";
import { APPS, type AppSlug, type IntegrationStatus } from "@/lib/integrations/catalog";

/**
 * Small pieces of the Figma "API Integrations" section (67:1768): status badge (Badge 6:57 with
 * 14px icon), app chip (Chip 11:1261), provider logo (Avatar 7:124 with initials).
 */

export type BadgeKind = "connected" | "error" | "attention" | "not_connected";

const BADGE: Record<BadgeKind, { box: string; icon?: IconName }> = {
  connected: { box: "bg-success-subtle text-success-fg", icon: "api/check-success" },
  error: { box: "bg-danger-subtle text-danger-fg", icon: "api/warning-danger" },
  attention: { box: "bg-danger-subtle text-danger-fg", icon: "api/warning-danger" },
  not_connected: { box: "bg-neutral-subtle text-neutral-fg" },
};

export function IntegrationBadge({ kind, children, className }: { kind: BadgeKind; children: ReactNode; className?: string }) {
  const b = BADGE[kind];
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center justify-center gap-1 rounded-full px-2.5 text-label-sm whitespace-nowrap",
        b.box,
        className,
      )}
    >
      {b.icon ? <Icon name={b.icon} size={14} /> : null}
      {children}
    </span>
  );
}

/** Label for a row status. Admins see "Key rejected" / "Test failed"; members "Needs attention". */
export function statusBadge(
  status: IntegrationStatus,
  errorCode: string | null,
  audience: "admin" | "member",
  connection: "api" | "mcp" | null = null,
): { kind: BadgeKind; label: string } {
  if (status === "connected") return { kind: "connected", label: "Connected" };
  if (status === "error") {
    if (audience === "member") return { kind: "attention", label: "Needs attention" };
    // Figma LS01 "Company CRM": an MCP server that didn't answer.
    if (connection === "mcp" && (errorCode === "unreachable" || errorCode === "timeout" || errorCode === "blocked")) return { kind: "error", label: "Unreachable" };
    return {
      kind: "error",
      label: errorCode === "unauthorized" || errorCode === "forbidden" ? "Key rejected" : "Test failed",
    };
  }
  return { kind: "not_connected", label: "Not connected" };
}

export function AppChip({ slug, label, withIcon = false }: { slug?: AppSlug; label?: string; withIcon?: boolean }) {
  const app = slug ? APPS.find((a) => a.slug === slug) : undefined;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-subtle px-3 py-1.5 text-label-sm whitespace-nowrap text-secondary">
      {withIcon && app ? <Icon name={app.icon} size={14} /> : null}
      {label ?? app?.name}
    </span>
  );
}

/** "Used by" chips: the first two apps, then "+N" (Figma ProviderRow). */
export function UsedByChips({ apps, max = 2 }: { apps: AppSlug[]; max?: number }) {
  if (apps.length === 0) return null;
  const shown = apps.slice(0, max);
  const rest = apps.length - shown.length;
  return (
    <>
      {shown.map((a) => (
        <AppChip key={a} slug={a} />
      ))}
      {rest > 0 ? <AppChip label={`+${rest}`} /> : null}
    </>
  );
}

export function ProviderLogo({ initials, tone, size = 32 }: { initials: string; tone: AvatarTone; size?: 32 | 40 }) {
  // Avatar derives initials from a name; pass the two letters as a "name" with a space.
  const name = initials.length === 2 ? `${initials[0]} ${initials[1]}` : initials;
  return <Avatar name={name} tone={tone} size={size} />;
}
