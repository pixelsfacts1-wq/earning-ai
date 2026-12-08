import { cn } from "./cn";
import { Icon } from "./icon";

/** Figma "EA/Logo" (19:1723). tone="ink" on dark panels, "surface" on light ones. */
export function Logo({ tone = "ink", className }: { tone?: "ink" | "surface"; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="flex size-9 items-center justify-center overflow-hidden rounded-sm bg-lime">
        <Icon name="lightning-fill" />
      </div>
      <span className={cn("text-h3", tone === "ink" ? "text-on-ink" : "text-primary")}>
        Earning AI
      </span>
    </div>
  );
}
