import { cn } from "@/components/ui/cn";

/** Figma "Kbd" (7:208): keyboard shortcut hint (Mono/Small on bg/subtle). */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "flex h-5.5 min-w-5.5 shrink-0 items-center justify-center rounded-xs border border-line bg-subtle px-1.25 font-mono text-mono-sm whitespace-nowrap text-secondary",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
