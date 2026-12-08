import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";
import { IconTile } from "@/components/ui/icon-tile";
import type { ToolWarning } from "@/lib/integrations/tool-health";
import { moduleBadge, toolHref, type ModuleDef } from "@/lib/modules";
import { StatusBadge } from "./status-badge";
import { ToolLink } from "./tool-link";

/**
 * Figma "EA/ToolCard" (19:1823). One tool in the hub grid; the whole card is the link.
 * Tone=Accent (featured) = cobalt card with a lime icon tile; otherwise white with a subtle tile.
 *
 * `warning` (Figma "Hub / Tool card · integration warning", 107:7099): an API the tool uses is in
 * error or paused by a spend cap. The card still opens the tool; the warning row below it is a
 * separate control (no link inside a link): "Fix" for admins, "Ask an admin" for members.
 */
export function ToolCard({ tool, className, warning }: { tool: ModuleDef; className?: string; warning?: ToolWarning }) {
  const accent = Boolean(tool.featured);
  const badge = moduleBadge(tool);
  const surface = accent ? "bg-accent hover:bg-accent-hover" : "bg-surface hover:shadow-soft";

  const content = (
    <>
      <div className="flex w-full items-center justify-between">
        <IconTile icon={tool.cardIcon} tone={accent ? "lime" : "subtle"} size={40} />
        {/* Figma IconButton "Open" (6:104). Decorative here: the card itself is the link. */}
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface transition-colors duration-150 group-hover:bg-subtle"
        >
          <Icon name="arrow-up-right" />
        </span>
      </div>
      <div aria-hidden className="w-full flex-1" />
      <div className={cn("flex w-full flex-col gap-1.5 break-words", accent ? "text-on-accent" : undefined)}>
        <h2 className={cn("text-h2", accent ? undefined : "text-primary")}>{tool.name}</h2>
        <p className={cn("text-body-sm", accent ? undefined : "text-secondary")}>
          {tool.cardDescription ?? tool.description}
        </p>
      </div>
    </>
  );

  if (!warning) {
    return (
      <ToolLink
        target={toolHref(tool)}
        className={cn(
          "group flex min-w-0 flex-col items-start gap-3 rounded-lg p-5 outline-none transition-[background-color,box-shadow] duration-150 focus-visible:shadow-focus-ring",
          surface,
          className,
        )}
      >
        {content}
        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      </ToolLink>
    );
  }

  return (
    <div
      className={cn(
        "group relative flex min-w-0 flex-col items-start gap-3 rounded-lg p-5 transition-[background-color,box-shadow] duration-150 has-[>a:focus-visible]:shadow-focus-ring",
        surface,
        className,
      )}
    >
      {/* Stretched link: the card area opens the tool; the warning row sits above it (z-10). */}
      <ToolLink
        target={toolHref(tool)}
        className="flex w-full flex-1 flex-col gap-3 outline-none after:absolute after:inset-0 after:rounded-lg after:content-['']"
      >
        {content}
      </ToolLink>
      <div className="relative z-10 flex w-full items-center gap-2 rounded-sm bg-warning-subtle py-2 pr-2 pl-2.5">
        <Icon name="warning" size={16} />
        <p className="min-w-0 flex-1 text-label-sm break-words text-warning-fg">
          <span className="sr-only">{tool.name}: </span>
          {warning.label}
        </p>
        <Link href={warning.href} className={cn(buttonClasses({ variant: "secondary", size: "sm" }), "shrink-0 outline-none focus-visible:shadow-focus-ring")}>
          {warning.action}
          <span className="sr-only"> for {warning.providerName ?? tool.name}</span>
        </Link>
      </div>
      <StatusBadge tone={badge.tone} className="relative">
        {badge.label}
      </StatusBadge>
    </div>
  );
}
