import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { SpendToolbar } from "@/components/spend/spend-pages";
import { Breadcrumb, CallLog, Card } from "@/components/spend/spend-ui";
import { cn } from "@/components/ui/cn";
import { listIntegrationsForAdmin } from "@/lib/integrations/store";
import { requireSpendAdmin } from "@/lib/spend/access";
import { count } from "@/lib/spend/format";
import { SPEND_OVERVIEW, callsView } from "@/lib/spend/views";
import { SpendSkeleton } from "../skeleton";

export const metadata: Metadata = { title: "API calls" };

/**
 * "View all calls" from the API / App detail pages: the full call log for the selected period,
 * filtered by API, app and feature, 50 per page. Not drawn in Figma; built from Spend/CallRow.
 */
export default function CallsPage(props: PageProps<"/admin/integrations/spend/calls">) {
  return (
    <Suspense fallback={<SpendSkeleton title="Calls" />}>
      <Content {...props} />
    </Suspense>
  );
}

async function Content({ searchParams }: PageProps<"/admin/integrations/spend/calls">) {
  await requireSpendAdmin();
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const page = Number(first(sp.page) ?? "1");
  const [items, v] = await Promise.all([
    listIntegrationsForAdmin(),
    callsView({ period: first(sp.period), from: first(sp.from), to: first(sp.to), api: first(sp.api), app: first(sp.app), feature: first(sp.feature), page: Number.isFinite(page) ? page : 1 }),
  ]);
  const keep: Record<string, string> = {};
  if (v.filters.api) keep.api = v.filters.api;
  if (v.filters.app) keep.app = v.filters.app;
  if (v.filters.feature) keep.feature = v.filters.feature;
  const qs = (p: number) => {
    const q = new URLSearchParams(keep);
    for (const [k, val] of new URLSearchParams(v.range.query)) q.set(k, val);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return `/admin/integrations/spend/calls${s ? `?${s}` : ""}`;
  };
  const from = v.total === 0 ? 0 : (v.page - 1) * v.pageSize + 1;
  const to = Math.min(v.total, v.page * v.pageSize);
  const pager = (p: number, label: string, disabled: boolean) =>
    disabled ? (
      <span aria-disabled="true" className="flex h-8 items-center rounded-full border border-line px-3 text-label-sm text-tertiary">{label}</span>
    ) : (
      <Link href={qs(p)} className={cn("flex h-8 items-center rounded-full border border-line-strong bg-surface px-3 text-label-sm text-primary outline-none transition-colors duration-150 hover:bg-subtle focus-visible:shadow-focus-ring")}>
        {label}
      </Link>
    );
  return (
    <>
      <PageHeader
        eyebrow={<Breadcrumb items={[{ label: "API Integrations", href: "/admin/integrations" }, { label: "Spend", href: SPEND_OVERVIEW }, { label: "Calls" }]} />}
        title="Calls"
        subtitle={`${v.title} · ${v.range.label} (UTC). Failed calls are logged at $0 unless the provider bills them.`}
      />
      <SpendToolbar count={items.length} range={v.range} basePath="/admin/integrations/spend/calls" keep={keep} />
      <Card labelledBy="calls-heading">
        <div className="flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 py-3">
          <h2 id="calls-heading" className="text-h3 text-primary">
            {v.title}
          </h2>
          <p className="text-caption text-tertiary">{v.total ? `${count(from)}–${count(to)} of ${count(v.total)} calls` : "No calls in this range"}</p>
        </div>
        <CallLog label={`Calls: ${v.title}`} col2={v.col2} rows={v.rows} empty="No calls in this range." />
        <nav aria-label="Pages" className="flex items-center justify-between gap-2 border-t border-line pt-3">
          {pager(v.page - 1, "Previous", v.page <= 1)}
          <span className="text-caption text-tertiary">
            Page {v.page} of {v.pages}
          </span>
          {pager(v.page + 1, "Next", v.page >= v.pages || v.page >= 200)}
        </nav>
      </Card>
    </>
  );
}
