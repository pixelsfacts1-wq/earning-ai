import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";
import { relativeTime, fullTimestamp } from "@/lib/format-time";
import { connectionLabel } from "@/lib/integrations/catalog";
import type { IntegrationView } from "@/lib/integrations/store";
import { IntegrationBadge, ProviderLogo, UsedByChips, statusBadge } from "./parts";

/**
 * Figma "API/ProviderRow" (65:5): logo + names (260), status (140), masked key hint (170,
 * admins only), "Used by" chips (fill), last test (96), action (100). 60px tall, top border.
 * Inside a narrower container (cards are @container) it stacks: identity + action, then the
 * status, hint, test time and chips wrap underneath.
 */
export function ProviderRow({
  item,
  now,
  audience,
  keyHint,
  action,
  onOpen,
  highlighted,
  showConnection,
}: {
  item: IntegrationView;
  now: number;
  audience: "admin" | "member";
  /** Admin only: masked hint ("sk-or-v1-…ab12") or null when there is no key. */
  keyHint?: string | null;
  action?: ReactNode;
  /** Admin only: clicking the row opens the provider panel (the action button is the accessible control). */
  onOpen?: () => void;
  /** Opened from a deep link (?provider=<id>, e.g. an app's "View integrations status"). */
  highlighted?: boolean;
  /** Lead data rows: the "Connection" pill (API / MCP / API or MCP), Figma EA/ProviderRow 542:57581. */
  showConnection?: boolean;
}) {
  const badge = statusBadge(item.status, item.lastErrorCode, audience, item.connection);
  const tested = testedLabel(item, now, audience);

  return (
    <li
      onClick={onOpen}
      id={`provider-${item.key}`}
      aria-current={highlighted ? "true" : undefined}
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-line bg-surface px-4 py-3",
        "@4xl:flex @4xl:h-[60px] @4xl:gap-4",
        onOpen && "cursor-pointer",
        highlighted && "scroll-mt-4 bg-warning-subtle",
      )}
    >
      <div className="flex h-9 min-w-0 items-center gap-3 @4xl:w-[260px] @4xl:shrink-0">
        <ProviderLogo initials={item.initials} tone={item.tone} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 whitespace-nowrap">
          <p className="truncate text-label text-primary">{item.name}</p>
          <p className="truncate text-caption text-tertiary">{item.tagline}</p>
        </div>
      </div>

      {showConnection ? (
        <div className="hidden h-6 items-center @4xl:flex @4xl:w-[110px] @4xl:shrink-0">
          <span className="inline-flex h-6 items-center rounded-full bg-ink px-2.5 text-label-sm whitespace-nowrap text-on-ink">
            {connectionLabel(item.connection ? [item.connection] : item.connections)}
          </span>
        </div>
      ) : null}

      {action ? <div className="col-start-2 row-start-1 flex justify-end @4xl:order-last @4xl:w-[100px] @4xl:shrink-0">{action}</div> : null}

      <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 @4xl:contents">
        <div className="flex h-6 items-start @4xl:w-[140px] @4xl:shrink-0">
          <IntegrationBadge kind={badge.kind}>{badge.label}</IntegrationBadge>
        </div>

        {audience === "admin" ? (
          <div className="flex h-4 items-center gap-1.5 @4xl:hidden @5xl:flex @5xl:w-[170px] @5xl:shrink-0">
            {keyHint ? (
              <>
                <Icon name="api/lock-simple" size={14} />
                <span className="truncate font-mono text-mono-sm text-secondary">
                  <span className="sr-only">Key ending </span>
                  {keyHint}
                </span>
              </>
            ) : (
              <span className="font-mono text-mono-sm text-tertiary">No key yet</span>
            )}
          </div>
        ) : null}

        <div
          className={cn(
            "flex min-w-0 items-center gap-1.5 overflow-hidden @4xl:h-7 @4xl:flex-1 max-@4xl:order-last max-@4xl:basis-full max-@4xl:flex-wrap",
            item.usedBy.length === 0 && "max-@4xl:hidden",
          )}
        >
          {item.usedBy.length > 0 ? <span className="sr-only">Used by: </span> : null}
          <UsedByChips apps={item.usedBy} />
        </div>

        <p className="text-caption text-tertiary @4xl:w-[96px] @4xl:shrink-0" title={tested.title}>
          {tested.label}
        </p>
      </div>
    </li>
  );
}

function testedLabel(item: IntegrationView, now: number, audience: "admin" | "member") {
  if (item.status === "not_connected") return { label: "Not set up" };
  if (!item.lastTestedAt) return { label: "Not tested" };
  const when = relativeTime(item.lastTestedAt, now);
  const title = fullTimestamp(item.lastTestedAt);
  if (item.status === "error") {
    return audience === "member" ? { label: "Ask an admin", title } : { label: `Failed ${lower(when)}`, title };
  }
  return { label: `Tested ${lower(when)}`, title };
}

function lower(s: string) {
  return s === "Just now" ? "just now" : s === "Yesterday" ? "yesterday" : s;
}
