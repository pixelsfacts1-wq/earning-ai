import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SpendDetail } from "@/components/spend/spend-pages";
import { listIntegrationsForAdmin } from "@/lib/integrations/store";
import { requireSpendAdmin } from "@/lib/spend/access";
import { isAppSlug } from "@/lib/spend/model";
import { SPEND_OVERVIEW, appDetailView } from "@/lib/spend/views";
import { SpendSkeleton } from "../../skeleton";

export const metadata: Metadata = { title: "App spend" };

/** Figma "Spend / App detail — LinkedIn OS" (87:5637). ?feature= filters the recent calls. */
export default function AppSpendPage(props: PageProps<"/admin/integrations/spend/app/[slug]">) {
  return (
    <Suspense fallback={<SpendSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}

async function Content({ params, searchParams }: PageProps<"/admin/integrations/spend/app/[slug]">) {
  await requireSpendAdmin();
  const { slug } = await params;
  if (!isAppSlug(slug)) notFound();
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const feature = first(sp.feature);
  const input = { period: first(sp.period), from: first(sp.from), to: first(sp.to), feature: feature && /^(__none|[a-z0-9][a-z0-9._:-]{0,59})$/.test(feature) ? feature : null };
  const [items, view] = await Promise.all([listIntegrationsForAdmin(), appDetailView(slug, input)]);
  return (
    <SpendDetail
      view={view}
      count={items.length}
      crumbs={[{ label: "API Integrations", href: "/admin/integrations" }, { label: "Spend", href: SPEND_OVERVIEW }, { label: view.title }]}
      basePath={`/admin/integrations/spend/app/${slug}`}
      keep={view.feature ? { feature: view.feature } : {}}
    />
  );
}
