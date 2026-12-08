import type { ReactNode } from "react";
import { Avatar, avatarToneFor } from "@/components/app/avatar";
import { cn } from "@/components/ui/cn";
import type { Profile } from "@/lib/auth/types";
import { fullTimestamp, relativeTime, shortDate } from "@/lib/format-time";
import { DecisionActions } from "./decision-actions";

/** What a row needs to say "by you · 11 Oct". */
export type DecisionContext = { currentAdminId: string; deciderNames: Map<string, string>; now: number };

/**
 * Figma "EA/RequestRow" (19:1889): white card, radius/md, 72px, 16px gaps, 20px side padding.
 * Columns: Avatar 40 · Person 220 · Company 160 · Intended use (fills) · requested time ·
 * Actions 180. Inside a narrow container (< 960px) the same content stacks (not in Figma).
 *
 * variant "pending"  = Reject + Approve (Figma Status=Pending)
 * variant "decided"  = outcome badge + "by you · 11 Oct" (Figma "Recently decided" rows)
 * variant "change"   = outcome + the button that reverses it (Approved / Rejected tabs; not in Figma)
 */
export function RequestRow({
  request,
  variant,
  context,
}: {
  request: Profile;
  variant: "pending" | "decided" | "change";
  context: DecisionContext;
}) {
  const name = request.full_name.trim() || request.email;
  const requested = relativeTime(request.created_at, context.now);

  return (
    <li
      className={cn(
        "grid grid-cols-[40px_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 rounded-md bg-surface p-4",
        "@[60rem]:flex @[60rem]:min-h-[72px] @[60rem]:items-center @[60rem]:gap-4 @[60rem]:px-5 @[60rem]:py-2.25",
      )}
    >
      <Avatar name={name} size={40} tone={avatarToneFor(request.id)} className="col-start-1 row-start-1" />

      <div className="col-start-2 row-start-1 flex min-w-0 flex-col gap-0.5 break-words @[60rem]:w-[220px] @[60rem]:shrink-0">
        <p className="text-label text-primary">{name}</p>
        <p className="text-body-sm text-secondary">{request.email}</p>
      </div>

      <div className="col-span-full row-start-2 flex min-w-0 flex-col gap-0.5 break-words @[60rem]:w-[160px] @[60rem]:shrink-0">
        <p className="text-caption text-tertiary">Company</p>
        <p className="text-body-sm text-primary">
          {request.company?.trim() || (
            <>
              <span aria-hidden>—</span>
              <span className="sr-only">Not given</span>
            </>
          )}
        </p>
      </div>

      <div className="col-span-full row-start-3 flex min-w-0 flex-col gap-0.5 break-words @[60rem]:flex-1">
        <p className="text-caption text-tertiary">Intended use</p>
        <p className="text-body-sm whitespace-pre-line text-secondary">{request.intended_use}</p>
      </div>

      <p className="col-start-3 row-start-1 pt-0.5 text-caption whitespace-nowrap text-tertiary @[60rem]:shrink-0 @[60rem]:pt-0">
        <span className="sr-only">Requested </span>
        <time dateTime={request.created_at} title={fullTimestamp(request.created_at)}>
          {requested}
        </time>
      </p>

      <div className="col-span-full row-start-4 flex min-w-0 flex-wrap items-center justify-between gap-3 @[60rem]:w-auto @[60rem]:min-w-[180px] @[60rem]:shrink-0 @[60rem]:flex-nowrap @[60rem]:justify-end">
        {variant === "pending" ? (
          <DecisionActions userId={request.id} name={name} mode="pending" />
        ) : (
          <>
            <Outcome request={request} context={context} />
            {variant === "change" ? (
              <DecisionActions
                userId={request.id}
                name={name}
                mode={request.status === "approved" ? "approved" : "rejected"}
              />
            ) : null}
          </>
        )}
      </div>
    </li>
  );
}

/** Figma decided-row Actions: Badge (Success / Danger) over "by you · 11 Oct". */
function Outcome({ request, context }: { request: Profile; context: DecisionContext }) {
  const approved = request.status === "approved";
  let by: ReactNode = null;
  if (request.decided_by) {
    by =
      request.decided_by === context.currentAdminId
        ? "you"
        : (context.deciderNames.get(request.decided_by)?.split(/\s+/)[0] ?? "an admin");
  }
  return (
    <div className="flex flex-col items-start gap-0.5 @[60rem]:w-[180px] @[60rem]:items-end">
      <span
        className={cn(
          "inline-flex h-6 shrink-0 items-center justify-center gap-1 rounded-full px-2.5 text-label-sm whitespace-nowrap",
          approved ? "bg-success-subtle text-success-fg" : "bg-danger-subtle text-danger-fg",
        )}
      >
        {approved ? "Approved" : "Rejected"}
      </span>
      {request.decided_at ? (
        <p className="text-caption whitespace-nowrap text-tertiary">
          {by ? <>by {by} · </> : null}
          <time dateTime={request.decided_at} title={fullTimestamp(request.decided_at)}>
            {shortDate(request.decided_at, context.now)}
          </time>
        </p>
      ) : null}
    </div>
  );
}
