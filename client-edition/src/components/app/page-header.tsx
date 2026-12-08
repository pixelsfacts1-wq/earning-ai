import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

/**
 * Figma "EA/PageHeader" (39:2103): page title block for app screens (80px tall, bottom
 * aligned). Eyebrow is optional (hidden in the hub); page-level buttons go in `actions`.
 */
export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex min-h-20 shrink-0 flex-wrap items-end gap-4", className)}>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1 break-words">
        {eyebrow ? <div className="text-caption text-tertiary">{eyebrow}</div> : null}
        <h1 className="max-w-full text-display text-primary max-sm:text-h1">{title}</h1>
        {subtitle ? <p className="max-w-full text-body text-secondary">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:w-full max-sm:shrink">{actions}</div> : null}
    </header>
  );
}
