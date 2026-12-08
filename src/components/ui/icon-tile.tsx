import { cn } from "./cn";
import { Icon, type IconName } from "./icon";

/** Figma "EA/IconTile" (19:1692). Square icon tile; tone sets the background. */
export type IconTileTone = "subtle" | "surface" | "accent" | "accent-soft" | "lime" | "ink";

const tones: Record<IconTileTone, string> = {
  subtle: "bg-subtle",
  surface: "border border-line bg-surface",
  accent: "bg-accent",
  "accent-soft": "bg-accent-subtle",
  lime: "bg-lime",
  ink: "bg-ink",
};

export function IconTile({
  icon,
  tone = "lime",
  size = 56,
  className,
}: {
  icon: IconName;
  tone?: IconTileTone;
  size?: 40 | 56;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center",
        size === 56 ? "size-14 rounded-md" : "size-10 rounded-sm",
        tones[tone],
        className,
      )}
    >
      <Icon name={icon} size={size === 56 ? 24 : 20} />
    </div>
  );
}
