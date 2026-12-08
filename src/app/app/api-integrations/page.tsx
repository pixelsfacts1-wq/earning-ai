import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { CategoryCard } from "@/components/integrations/category-card";
import { ProviderRow } from "@/components/integrations/provider-row";
import { Alert } from "@/components/ui/alert";
import { requireApproved } from "@/lib/auth/dal";
import { requestTime } from "@/lib/format-time";
import { CATEGORIES, appName } from "@/lib/integrations/catalog";
import { adminContactName, adminContactNames, listIntegrationsForMember } from "@/lib/integrations/store";
import { pausedNotices } from "@/lib/spend/budget";
import { listJoinOr } from "@/lib/spend/format";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ScrollToProvider } from "@/components/integrations/scroll-to-provider";

export const metadata: Metadata = { title: "API Integrations" };

const SUBTITLE = "See which services your workspace is connected to. Only admins can add, test or change keys.";

/**
 * /app/api-integrations: the tool's public URL (hub card, apps menu, search, other apps link
 * here). Members get Figma "API / Member view (read-only)" (72:5006): statuses and which tools
 * use each API, no keys and no actions. Admins are sent to /admin/integrations.
 */
export default function ApiIntegrationsPage({ searchParams }: PageProps<"/app/api-integrations">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="flex-1" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

// Pages render in parallel with their layout: this content is gated by its own requireApproved().
async function Content({ searchParams }: { searchParams: PageProps<"/app/api-integrations">["searchParams"] }) {
  const user = await requireApproved();
  const sp = await searchParams;
  const spend = (Array.isArray(sp.view) ? sp.view[0] : sp.view) === "spend";
  if (user.profile.role === "admin") redirect(spend ? "/admin/integrations?view=spend" : "/admin/integrations");

  if (spend) return <MemberSpendNotice />;

  const [items, adminName, paused] = await Promise.all([listIntegrationsForMember(), adminContactName(), pausedNotices().catch(() => [])]);
  const now = requestTime();
  // ?provider=<id>: a tool's "View integrations status" / "Ask an admin" link for one API.
  const wanted = Array.isArray(sp.provider) ? sp.provider[0] : sp.provider;
  const focus = wanted ? (items.find((i) => i.key === wanted) ?? null) : null;
  const ask = adminName ? `Ask an admin — ${adminName} manages integrations for this workspace.` : "Ask an admin of this workspace.";

  return (
    <>
      <PageHeader title="API Integrations" subtitle={SUBTITLE} />
      {focus && focus.status !== "connected" ? (
        <Alert tone="danger" title={focus.status === "error" ? `${focus.name} rejected its key` : `${focus.name} isn’t connected`}>
          {`${focus.usedBy.length > 0 ? `${focus.usedBy.map(appName).join(", ")} can’t use it until it’s fixed. ` : ""}Only admins can change keys. ${ask}`}
        </Alert>
      ) : null}
      {paused.map((p) => (
        // Figma "Alert/In-tool paused notice": no amounts, just what is paused and until when.
        <Alert key={`${p.app}-${p.api}`} tone="warning" title={p.workspace ? `API calls are paused until ${p.resumes}` : `${p.api ? `${p.app === "Every tool" ? p.api : `${p.app} · ${p.api}`}` : p.app} is paused until ${p.resumes}`}>
          {p.workspace
            ? "The workspace reached its monthly limit. Your work is saved. Ask an admin to raise the limit in API Integrations → Spend."
            : `${p.app === "Every tool" ? `Tools can’t use ${p.api}` : p.api ? `${p.app} can’t use ${p.api}` : `${p.app} can’t make API calls`} until then because it reached its monthly limit. Your work is saved. Ask an admin to raise the limit in API Integrations → Spend.`}
        </Alert>
      ))}
      <Alert tone="info" title="You have member access">
        {adminName
          ? `Need a new API or a key changed? Ask an admin — ${adminName} manages integrations for this workspace.`
          : "Need a new API or a key changed? Ask an admin of this workspace."}
      </Alert>
      {focus ? <ScrollToProvider id={`provider-${focus.key}`} /> : null}
      <div className="flex w-full flex-col gap-4">
        {CATEGORIES.map((cat) => {
          const rows = items.filter((i) => i.category === cat);
          if (rows.length === 0) return null;
          return (
            <CategoryCard
              key={cat}
              category={cat}
              connected={rows.filter((r) => r.status === "connected").length}
              total={rows.length}
              caption={cat === "custom" ? "APIs your admins added" : undefined}
            >
              {rows.map((item) => (
                <ProviderRow key={item.key} item={item} now={now} audience="member" highlighted={item.key === focus?.key} />
              ))}
            </CategoryCard>
          );
        })}
      </div>
    </>
  );
}

/**
 * Figma "Spend / Member view" (87:6301): a member who follows a Spend link. No numbers, only who
 * to ask. The Spend tab itself is never shown to members.
 */
async function MemberSpendNotice() {
  const [names, items] = await Promise.all([adminContactNames(), listIntegrationsForMember()]);
  return (
    <>
      <PageHeader title="API Integrations" subtitle="See which APIs your tools use. Only admins can see spend or change keys." />
      <nav aria-label="API Integrations views" className="flex">
        <div className="flex items-start rounded-full bg-surface p-1">
          <Link href="/app/api-integrations" className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-label whitespace-nowrap text-on-ink outline-none focus-visible:shadow-focus-ring">
            Integrations
            <span className="text-label-sm text-on-ink-muted">{items.length}</span>
          </Link>
        </div>
      </nav>
      <section className="rounded-md bg-surface px-4 py-6">
        <EmptyState
          icon="spend/lock-simple-accent-lg"
          className="h-[300px] min-h-[300px] max-sm:h-auto"
          title="Spend is visible to admins only"
          body={`You followed a link to API costs. Ask an admin${names.length ? ` — ${listJoinOr(names)} —` : ""} if you need numbers. You can still see which APIs your tools use on the Integrations tab.`}
          actions={
            <ButtonLink href="/app/api-integrations" variant="secondary">
              Back to Integrations
            </ButtonLink>
          }
        />
      </section>
    </>
  );
}
