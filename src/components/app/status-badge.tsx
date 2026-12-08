import { cn } from "@/components/ui/cn";
import type { BadgeTone } from "@/lib/modules";

/** Figma "Badge" (6:57): pill status label. The label is always visible (colour is never alone). */
const tones: Record<BadgeTone, string> = {
  lime: "bg-lime text-on-lime",
  success: "bg-success-subtle text-success-fg",
  neutral: "bg-neutral-subtle text-neutral-fg",
};

export function StatusBadge({
  tone,
  children,
  className,
}: {
  tone: BadgeTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center justify-center gap-1 rounded-full px-2.5 text-label-sm whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
