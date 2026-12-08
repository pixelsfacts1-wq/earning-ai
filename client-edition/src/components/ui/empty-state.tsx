import type { ReactNode } from "react";
import { cn } from "./cn";
import { Icon, type IconName } from "./icon";

/**
 * Figma "EA/EmptyState" (19:1717), as in "App / Access requests — none waiting" (9:1240):
 * white card, radius/lg, 48px padding, centred IconTile (accent-subtle, 24px icon), H1 title,
 * body and an actions row, 16px apart. Stretches to fill its parent.
 */
export function EmptyState({
  icon = "check-circle-accent",
  title,
  body,
  actions,
  className,
}: {
  icon?: IconName;
  title: ReactNode;
  body?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "flex flex-col items-center justify-center gap-4 rounded-lg bg-surface p-12 text-center max-sm:px-5 max-sm:py-10",
        className,
      )}
    >
      <div className="flex size-14 shrink-0 items-center justify-center rounded-md bg-accent-subtle">
        <Icon name={icon} size={24} />
      </div>
      <h2 className="w-full max-w-[520px] text-h1 break-words text-primary">{title}</h2>
      {body ? <p className="w-full max-w-[480px] text-body break-words text-secondary">{body}</p> : null}
      {actions ? <div className="flex flex-wrap items-center justify-center gap-2">{actions}</div> : null}
    </section>
  );
}
