import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { DecisionFeedbackProvider } from "@/components/admin/decision-feedback";
import { RequestRow, type DecisionContext } from "@/components/admin/request-row";
import { StatusTabs } from "@/components/admin/status-tabs";
import { REQUESTS_PANEL_ID, tabHref, tabId } from "@/components/admin/tabs-config";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  LIST_LIMIT,
  deciderNames,
  getAccessRequestCounts,
  listRecentlyDecided,
  listRequestsByStatus,
} from "@/lib/admin";
import { requireAdmin } from "@/lib/auth/dal";
import type { AccessStatus, Profile } from "@/lib/auth/types";
import { requestTime } from "@/lib/format-time";

export const metadata: Metadata = { title: "Access requests" };

const STATUSES: readonly AccessStatus[] = ["pending", "approved", "rejected"];

function parseStatus(value: string | string[] | undefined): AccessStatus {
  const v = Array.isArray(value) ? value[0] : value;
  return STATUSES.includes(v as AccessStatus) ? (v as AccessStatus) : "pending";
}

/**
 * Figma "App / Access requests" (9:872) and "— none waiting" (9:1116).
 * /admin            = Pending tab (+ "Recently decided")
 * /admin?status=approved | rejected = decided lists, where a decision can be reversed
 * (the database allows approved <-> rejected; nothing can go back to pending).
 */
export default function AccessRequestsPage({ searchParams }: PageProps<"/admin">) {
  return (
    <>
      <PageHeader
        title="Access requests"
        subtitle="Approve or reject who gets into Earning AI. Approved people can log in straight away."
      />
      <Suspense fallback={<RequestsSkeleton />}>
        <Requests searchParams={searchParams} />
      </Suspense>
    </>
  );
}

// Pages render in parallel with their layout: this content is gated by its own requireAdmin().
async function Requests({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  const admin = await requireAdmin();
  const status = parseStatus((await searchParams).status);

  const [counts, list, recent] = await Promise.all([
    getAccessRequestCounts(),
    listRequestsByStatus(status),
    status === "pending" ? listRecentlyDecided(5) : Promise.resolve([] as Profile[]),
  ]);
  const names = await deciderNames(
    [...list, ...recent].map((r) => r.decided_by).filter((id): id is string => Boolean(id) && id !== admin.id),
  );
  const context: DecisionContext = { currentAdminId: admin.id, deciderNames: names, now: requestTime() };
  const truncated = counts[status] > list.length && list.length === LIST_LIMIT;

  return (
    <>
      <StatusTabs active={status} counts={counts} />
      <div
        id={REQUESTS_PANEL_ID}
        role="tabpanel"
        aria-labelledby={tabId(status)}
        className="@container flex min-w-0 flex-1 flex-col gap-4"
      >
        <DecisionFeedbackProvider>
          {list.length === 0 ? (
            <EmptyPanel status={status} />
          ) : (
            <>
              <ul aria-label={`${labelOf(status)} requests`} className="flex flex-col gap-2">
                {list.map((r) => (
                  <RequestRow
                    key={r.id}
                    request={r}
                    variant={status === "pending" ? "pending" : "change"}
                    context={context}
                  />
                ))}
              </ul>
              {truncated ? (
                <p className="text-caption text-tertiary">
                  Showing the latest {LIST_LIMIT} of {counts[status]}.
                </p>
              ) : null}
              {status === "pending" && recent.length > 0 ? (
                <section aria-labelledby="recently-decided" className="flex flex-col gap-3">
                  <h2 id="recently-decided" className="text-h3 text-primary">
                    Recently decided
                  </h2>
                  <ul className="flex flex-col gap-2">
                    {recent.map((r) => (
                      <RequestRow key={r.id} request={r} variant="decided" context={context} />
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          )}
        </DecisionFeedbackProvider>
      </div>
    </>
  );
}

function labelOf(status: AccessStatus) {
  return status === "pending" ? "Pending" : status === "approved" ? "Approved" : "Rejected";
}

/** Figma 9:1240 for Pending; the Approved / Rejected versions follow the same pattern. */
function EmptyPanel({ status }: { status: AccessStatus }) {
  const copy = {
    pending: {
      title: "No requests waiting",
      body: "New access requests will appear here for you to approve or reject.",
      action: { label: "View approved", href: tabHref("approved") },
    },
    approved: {
      title: "No one approved yet",
      body: "People you approve will appear here. You can revoke their access at any time.",
      action: { label: "View pending", href: tabHref("pending") },
    },
    rejected: {
      title: "No rejected requests",
      body: "Requests you reject will appear here, and you can still approve them later.",
      action: { label: "View pending", href: tabHref("pending") },
    },
  }[status];

  return (
    <EmptyState
      className="min-h-[360px] flex-1"
      title={copy.title}
      body={copy.body}
      actions={
        <ButtonLink href={copy.action.href} variant="secondary" scroll={false}>
          {copy.action.label}
        </ButtonLink>
      }
    />
  );
}

function RequestsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading requests" className="flex flex-1 flex-col gap-4">
      <div className="h-11 w-[332px] max-w-full rounded-full bg-surface" />
      <div className="flex flex-col gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[72px] rounded-md bg-surface" />
        ))}
      </div>
    </div>
  );
}
