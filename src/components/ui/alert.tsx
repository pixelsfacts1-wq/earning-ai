import type { ReactNode } from "react";
import { cn } from "./cn";
import { Icon, type IconName } from "./icon";

/**
 * Figma "EA/Alert" (19:1936). Inline message for form outcomes.
 * warning = pending approval · danger = rejected or error · info = notice · success = done.
 */
export type AlertTone = "warning" | "danger" | "info" | "success";

const tones: Record<AlertTone, { box: string; title: string; icon: IconName }> = {
  warning: { box: "bg-warning-subtle", title: "text-warning-fg", icon: "warning" },
  danger: { box: "bg-danger-subtle", title: "text-danger-fg", icon: "prohibit" },
  info: { box: "bg-accent-subtle", title: "text-accent-fg", icon: "info" },
  success: { box: "bg-success-subtle", title: "text-success-fg", icon: "check-circle-success" },
};

export function Alert({
  tone,
  title,
  children,
  className,
}: {
  tone: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const t = tones[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex w-full items-start gap-3 rounded-sm px-3.5 py-3 outline-none", t.box, className)}
    >
      <Icon name={t.icon} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 break-words">
        {title ? <p className={cn("text-label", t.title)}>{title}</p> : null}
        {children ? <p className="text-body-sm text-primary">{children}</p> : null}
      </div>
    </div>
  );
}
