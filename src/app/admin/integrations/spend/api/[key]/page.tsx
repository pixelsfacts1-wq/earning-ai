import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SpendDetail } from "@/components/spend/spend-pages";
import { isBuiltinProvider } from "@/lib/integrations/catalog";
import { listIntegrationsForAdmin } from "@/lib/integrations/store";
import { requireSpendAdmin } from "@/lib/spend/access";
import { SPEND_OVERVIEW, apiDetailView } from "@/lib/spend/views";
import { SpendSkeleton } from "../../skeleton";

export const metadata: Metadata = { title: "API spend" };

const KEY_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|custom-removed)$/;

/** Figma "Spend / API detail — OpenRouter" (87:5471). key = provider id or custom API id. */
export default function ApiSpendPage(props: PageProps<"/admin/integrations/spend/api/[key]">) {
  return (
    <Suspense fallback={<SpendSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}

async function Content({ params, searchParams }: PageProps<"/admin/integrations/spend/api/[key]">) {
  await requireSpendAdmin();
  const { key: raw } = await params;
  const key = decodeURIComponent(raw);
  if (!isBuiltinProvider(key) && !KEY_RE.test(key)) notFound();
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const input = { period: first(sp.period), from: first(sp.from), to: first(sp.to) };
  const [items, view] = await Promise.all([listIntegrationsForAdmin(), apiDetailView(key, input)]);
  if (!view) notFound();
  const keep: Record<string, string> = {};
  return (
    <SpendDetail
      view={view}
      count={items.length}
      crumbs={[{ label: "API Integrations", href: "/admin/integrations" }, { label: "Spend", href: SPEND_OVERVIEW }, { label: view.title }]}
      basePath={`/admin/integrations/spend/api/${encodeURIComponent(key)}`}
      keep={keep}
    />
  );
}
