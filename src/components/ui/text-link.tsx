import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "./cn";

/** Inline accent link (Label/Default, accent/fg), e.g. "Request access". */
export function TextLink({ className, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "rounded-2xs text-label text-accent-fg underline-offset-2 outline-none hover:underline focus-visible:shadow-focus-ring",
        className,
      )}
      {...props}
    />
  );
}
