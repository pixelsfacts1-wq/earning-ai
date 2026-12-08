import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { IntegrationsAdmin, PAGE_SUBTITLE } from "@/components/integrations/integrations-admin";
import { requireAdmin } from "@/lib/auth/dal";
import { requestTime } from "@/lib/format-time";
import { listIntegrationsForAdmin } from "@/lib/integrations/store";
import { CATEGORIES, type Category } from "@/lib/integrations/catalog";
import { SpendOverview } from "@/components/spend/spend-pages";
import { requireSpendAdmin } from "@/lib/spend/access";
import { overviewView, spendBanner } from "@/lib/spend/views";

export const metadata: Metadata = { title: "API Integrations" };

/**
 * /admin/integrations: Figma "API Integrations · 22 Oct" (67:1768), admin version inside the
 * admin shell (sidebar: API Integrations active). ?view=spend = Spend overview (Figma "API Spend
 * · 22 Oct" 87:5139; ?period=month|30d|custom&from=&to=).
 * ?provider=<provider id | custom API id> opens that provider's panel (the gateway's fixUrl).
 * ?category=<category> (e.g. lead_data, LinkedIn OS "Manage in Earning AI") scrolls to that card.
 * Members are sent to the read-only /app/api-integrations (this route 404s for them).
 */
export default function IntegrationsPage({ searchParams }: PageProps<"/admin/integrations">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

// Pages render in parallel with their layout: this content is gated by its own requireAdmin().
async function Content({ searchParams }: { searchParams: PageProps<"/admin/integrations">["searchParams"] }) {
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const view = first(sp.view) === "spend" ? "spend" : "integrations";
  if (view === "spend") {
    await requireSpendAdmin();
    const [items, overview] = await Promise.all([
      listIntegrationsForAdmin(),
      overviewView({ period: first(sp.period), from: first(sp.from), to: first(sp.to) }),
    ]);
    return <SpendOverview view={overview} count={items.length} />;
  }
  await requireAdmin();
  const [items, alerts] = await Promise.all([listIntegrationsForAdmin(), spendBanner()]);
  const wanted = Array.isArray(sp.provider) ? sp.provider[0] : sp.provider;
  const initialOpen = view === "integrations" && wanted ? (items.find((i) => i.key === wanted)?.key ?? null) : null;
  const cat = first(sp.category);
  const initialCategory = cat && (CATEGORIES as readonly string[]).includes(cat) ? (cat as Category) : null;
  // key: a new ?provider= link remounts the list so its panel opens even on client navigation.
  return <IntegrationsAdmin key={initialOpen ?? ""} items={items} now={requestTime()} view={view} initialOpen={initialOpen} initialCategory={initialCategory} spendAlert={alerts} />;
}

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading integrations" className="flex flex-1 flex-col gap-4">
      <PageHeader title="API Integrations" subtitle={PAGE_SUBTITLE} />
      <div className="h-11 w-[216px] max-w-full rounded-full bg-surface" />
      <div className="flex flex-col gap-4">
        {[286, 166, 106].map((h) => (
          <div key={h} className="rounded-md bg-surface" style={{ height: h }} />
        ))}
      </div>
    </div>
  );
}
