import Link from "next/link";
import type { ComponentProps } from "react";
import type { ToolLink as ToolLinkTarget } from "@/lib/modules";

/**
 * Link to a tool. External tools open in a new tab with rel="noopener noreferrer" (no
 * window.opener, no Referer leaking /app URLs); in-app paths use next/link.
 */
export function ToolLink({
  target,
  children,
  ...props
}: { target: ToolLinkTarget } & Omit<ComponentProps<"a">, "href" | "target" | "rel">) {
  if (target.external) {
    return (
      <a href={target.href} target="_blank" rel="noopener noreferrer" {...props}>
        {children}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  return (
    <Link href={target.href} {...props}>
      {children}
    </Link>
  );
}
