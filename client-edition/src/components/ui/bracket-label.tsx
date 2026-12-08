import { cn } from "./cn";

/** Figma "EA/BracketLabel" (19:1733): mono uppercase eyebrow inside viewfinder corners. */
export function BracketLabel({
  children,
  tone = "ink",
  className,
}: {
  children: React.ReactNode;
  tone?: "ink" | "surface";
  className?: string;
}) {
  const color = tone === "ink" ? "text-on-ink-muted border-on-ink-muted" : "text-secondary border-secondary";
  const corner = "pointer-events-none absolute size-2.5 border-solid";
  return (
    <div className={cn("relative inline-flex w-fit items-center px-2.5 py-1.5", color, className)}>
      <span className="whitespace-nowrap font-mono text-eyebrow uppercase">{children}</span>
      <span aria-hidden className={cn(corner, "top-0 left-0 border-t-[1.5px] border-l-[1.5px]")} />
      <span aria-hidden className={cn(corner, "top-0 right-0 border-t-[1.5px] border-r-[1.5px]")} />
      <span aria-hidden className={cn(corner, "bottom-0 left-0 border-b-[1.5px] border-l-[1.5px]")} />
      <span aria-hidden className={cn(corner, "right-0 bottom-0 border-r-[1.5px] border-b-[1.5px]")} />
    </div>
  );
}
