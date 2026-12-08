import type { Metadata } from "next";
import { Suspense } from "react";
import { BudgetsForm } from "@/components/spend/budgets-form";
import { listIntegrationsForAdmin } from "@/lib/integrations/store";
import { requireSpendAdmin } from "@/lib/spend/access";
import { alertsEmailConfigured } from "@/lib/spend/notify";
import { budgetsView } from "@/lib/spend/views";
import { SpendSkeleton } from "../skeleton";

export const metadata: Metadata = { title: "Budgets & alerts" };

/** Figma "Spend / Budgets & alerts" (87:5803). ?cap=api:<id>|app:<slug> opens that cap. */
export default function BudgetsPage(props: PageProps<"/admin/integrations/spend/budgets">) {
  return (
    <Suspense fallback={<SpendSkeleton title="Budgets & alerts" />}>
      <Content {...props} />
    </Suspense>
  );
}

async function Content({ searchParams }: PageProps<"/admin/integrations/spend/budgets">) {
  const user = await requireSpendAdmin();
  const sp = await searchParams;
  const capParam = Array.isArray(sp.cap) ? sp.cap[0] : sp.cap;
  const cap = capParam && /^(api:[0-9a-f-]{36}|app:[a-z-]{2,30})$/.test(capParam) ? capParam : null;
  const [items, view] = await Promise.all([listIntegrationsForAdmin(), budgetsView(user.id, alertsEmailConfigured())]);
  return <BudgetsForm key={cap ?? ""} view={view} count={items.length} initialCap={cap} />;
}
