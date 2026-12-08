import type { ReactNode } from "react";
import { CATEGORY_INFO, type Category } from "@/lib/integrations/catalog";

/**
 * Figma "Category/*" (67:1942 …): white card, radius/md, 16px side padding; header = H3 name +
 * caption ("3 of 4 connected · used for writing, research and replies"); rows; optional footer.
 */
export function CategoryCard({
  category,
  connected,
  total,
  caption,
  footer,
  action,
  children,
}: {
  category: Category;
  connected: number;
  total: number;
  /** Overrides the "x of y connected" caption (Custom: "APIs you added yourself"). */
  caption?: string;
  footer?: ReactNode;
  /** Header action on the right (Lead data: "Add lead source", Figma LS01). */
  action?: ReactNode;
  children: ReactNode;
}) {
  const info = CATEGORY_INFO[category];
  const id = `category-${category}`;
  const text = caption ?? `${connected} of ${total} connected${info.purpose ? ` · ${info.purpose}` : ""}`;
  return (
    <section aria-labelledby={id} className="@container flex w-full flex-col overflow-hidden rounded-md bg-surface px-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-3">
        <h2 id={id} className="text-h3 whitespace-nowrap text-primary">
          {info.label}
        </h2>
        <p className="min-w-0 flex-1 text-caption text-tertiary">{text}</p>
        {action ? <div className="ml-auto shrink-0">{action}</div> : null}
      </div>
      <ul className="flex flex-col">{children}</ul>
      {footer ? <div className="flex items-start border-t border-line pt-2 pb-3">{footer}</div> : null}
    </section>
  );
}
