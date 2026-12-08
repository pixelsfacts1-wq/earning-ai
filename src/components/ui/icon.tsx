import Image from "next/image";
import { cn } from "./cn";

/**
 * Icons exported from the Figma library (Phosphor, recoloured per the design) live in
 * /public/icons. Each file already carries its design colour, so pick the file for the slot.
 */
export type IconName =
  | "lightning-fill"
  | "linkedin-logo"
  | "users-three"
  | "file-text"
  | "plugs-connected"
  | "chart-line-up"
  | "globe-simple"
  | "video-camera"
  | "stack"
  | "warning"
  | "prohibit"
  | "info"
  | "check-circle"
  | "check-circle-success"
  | "envelope-simple"
  | "eye"
  // App shell (Figma Topbar 39:2170 / ToolCard 19:1823)
  | "magnifying-glass"
  | "bell"
  | "caret-down"
  | "dot-grid"
  | "arrow-up-right"
  // Tool icons on light surfaces (text/primary), from EA/ToolCard
  | "tool/linkedin-logo"
  | "tool/users-three"
  | "tool/file-text"
  | "tool/plugs-connected"
  | "tool/chart-line-up"
  | "tool/globe-simple"
  | "tool/video-camera"
  | "tool/stack"
  // Admin area: AppSidebar (Figma EA/AppSidebar 19:1767, muted icons on the ink panel)
  | "nav/squares-four"
  | "nav/linkedin-logo"
  | "nav/users-three"
  | "nav/file-text"
  | "nav/plugs-connected"
  | "nav/chart-line-up"
  | "nav/globe-simple"
  | "nav/video-camera"
  | "nav/stack"
  | "nav/shield-check-fill"
  | "nav/shield-check-fill-muted"
  | "nav/gear-six"
  | "nav/gear-six-active"
  | "sign-out"
  | "check-circle-accent"
  // Not in Figma (Phosphor "list" / "x"): small-screen sidebar drawer
  | "list"
  | "x-on-ink"
  // API Integrations (Figma section 67:1768; Phosphor, recoloured per slot)
  | "nav/plugs-connected-active"
  | "api/lock-simple"
  | "api/lock-simple-field"
  | "api/plus-on-ink"
  | "api/plus-sm-on-ink"
  | "api/plus-sm"
  | "api/check-success"
  | "api/check-on-ink"
  | "api/warning-danger"
  | "api/x"
  | "api/x-primary"
  | "api/caret-down-sm"
  | "api/link-simple"
  | "api/tag"
  | "api/trash-danger"
  | "api/trash-warning"
  | "api/trash-on-ink"
  | "api/plugs-connected"
  // Lead sources (Figma "Nov 15 · Lead sources (Earning AI)" 542:57484)
  | "api/flow-arrow"
  | "api/flow-arrow-field"
  | "api/magnifying-glass-primary"
  | "api/check-primary"
  | "api/arrows-clockwise"
  | "api/plugs-connected-accent"
  | "api/plugs-connected-accent-lg"
  | "api/app-linkedin-logo"
  | "api/app-users-three"
  | "api/app-globe-simple"
  | "api/app-video-camera"
  | "api/app-stack"
  // API Spend (Figma section "API Spend · 22 Oct"; Phosphor, recoloured per slot)
  | "spend/download-simple"
  | "spend/bell-on-ink"
  | "spend/calendar-blank"
  | "spend/caret-right"
  | "spend/caret-down-tertiary"
  | "spend/check-accent"
  | "spend/check-on-ink-sm"
  | "spend/plus-secondary"
  | "spend/squares-four"
  | "spend/squares-four-on-accent"
  | "spend/arrow-up-right"
  | "spend/chart-line-up-accent-lg"
  | "spend/lock-simple-accent-lg";

export function Icon({
  name,
  size = 20,
  className,
  label,
}: {
  name: IconName;
  size?: 14 | 16 | 20 | 24;
  className?: string;
  /** Accessible name. Omit for decorative icons. */
  label?: string;
}) {
  return (
    <Image
      src={`/icons/${name}.svg`}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      width={size}
      height={size}
      unoptimized
      draggable={false}
      className={cn("block shrink-0 select-none", className)}
      style={{ width: size, height: size }}
    />
  );
}
