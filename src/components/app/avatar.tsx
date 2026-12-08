import { cn } from "@/components/ui/cn";

/** Initials from a full name: "Richa Kapoor" -> "RK", "Cher" -> "CH". */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return Array.from(parts[0]).slice(0, 2).join("").toUpperCase();
  return (Array.from(parts[0])[0] + Array.from(parts[parts.length - 1])[0]).toUpperCase();
}

/** Figma "Avatar" (7:124) tones. */
export type AvatarTone = "lime" | "cobalt" | "sky" | "warning" | "danger" | "ink";

const tones: Record<AvatarTone, string> = {
  lime: "bg-lime text-on-lime",
  cobalt: "bg-accent-subtle text-accent-fg",
  sky: "bg-sky-subtle text-sky-fg",
  warning: "bg-warning-subtle text-warning-fg",
  danger: "bg-danger-subtle text-danger-fg",
  ink: "bg-ink text-on-ink",
};

const LIST_TONES: AvatarTone[] = ["cobalt", "sky", "warning", "danger", "ink"];

/**
 * A stable tone per person (Figma's request list mixes Cobalt, Sky, Warning, Danger and Ink).
 * Decorative only: the tone never encodes status.
 */
export function avatarToneFor(key: string): AvatarTone {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return LIST_TONES[h % LIST_TONES.length];
}

/**
 * Figma "Avatar" (7:124): size 32 (topbar, sidebar; tone Lime) or 40 (request rows).
 * Decorative: the name is always shown or labelled next to it.
 */
export function Avatar({
  name,
  size = 32,
  tone = "lime",
  className,
}: {
  name: string;
  size?: 32 | 40;
  tone?: AvatarTone;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full whitespace-nowrap",
        size === 40 ? "size-10 text-label" : "size-8 text-label-sm",
        tones[tone],
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}
