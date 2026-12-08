"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/app/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { CATEGORIES, PROVIDERS, POPULAR_PROVIDERS, appName, type Category } from "@/lib/integrations/catalog";
import type { AdminIntegrationView } from "@/lib/integrations/store";
import { AddApiDialog, LEAD_PRESETS, type Preset } from "./add-api-dialog";
import { CategoryCard } from "./category-card";
import { DisconnectDialog } from "./disconnect-dialog";
import { IntegrationBadge, ProviderLogo } from "./parts";
import { ProviderDrawer } from "./provider-drawer";
import { ProviderRow } from "./provider-row";
import { VIEW_PANEL_ID, ViewTabs, viewTabId, type IntegrationsView } from "./view-tabs";

type Notice = { title: string; body: string };

export const PAGE_SUBTITLE =
  "Add an API key or MCP server once and every tool in Earning AI can use it. Only admins can see or change keys.";

type Adding = { category: Category; preset?: Preset } | null;

/** Lead data rows that open the Add API dialog (API | MCP) instead of the key drawer. */
function opensDialog(item: AdminIntegrationView) {
  return item.connection === "mcp" || (!item.connected && item.category === "lead_data" && (LEAD_PRESETS as readonly string[]).includes(item.provider));
}

/**
 * Admin "API / Overview" (Figma 67:1769) and "Empty state" (72:4764), with the provider panel,
 * Disconnect and Add API dialogs. Data comes from the server (no keys, only masked hints).
 */
export function IntegrationsAdmin({
  items,
  now,
  view,
  initialOpen = null,
  initialCategory = null,
  spendAlert = null,
}: {
  items: AdminIntegrationView[];
  now: number;
  view: IntegrationsView;
  /** Provider id or custom API id from `?provider=` (gateway error fixUrl): opens its panel. */
  initialOpen?: string | null;
  /** `?category=lead_data` (LinkedIn OS "Manage in Earning AI"): scrolls to that card. */
  initialCategory?: Category | null;
  /** Latest spend alert this period (in-app alerts), shown as a banner linking to Spend. */
  spendAlert?: { title: string; body: string; href?: string } | null;
}) {
  const [openKey, setOpenKey] = useState<string | null>(initialOpen);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [adding, setAdding] = useState<Adding>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [showAll, setShowAll] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);

  const open = items.find((i) => i.key === openKey) ?? null;
  const confirming = items.find((i) => i.key === confirmKey) ?? null;

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  useEffect(() => {
    if (initialCategory) document.getElementById(`category-${initialCategory}`)?.scrollIntoView({ block: "start" });
  }, [initialCategory]);

  function done(n: Notice) {
    setOpenKey(null);
    setConfirmKey(null);
    setAdding(null);
    setNotice(n);
  }

  const connectedCount = items.filter((i) => i.status === "connected").length;
  const errorCount = items.filter((i) => i.status === "error").length;
  const notConnectedCount = items.filter((i) => i.status === "not_connected").length;
  const anyConnected = items.some((i) => i.connected);
  const errored = items.filter((i) => i.status === "error");

  const fallbackFor = (item: AdminIntegrationView) =>
    items.find((i) => i.key !== item.key && i.category === "ai_models" && i.status === "connected")?.name ?? null;

  const addButton = (
    <Button variant="primary" onClick={() => setAdding({ category: "custom" })}>
      <Icon name="api/plus-on-ink" />
      Add API
    </Button>
  );

  return (
    <>
      <PageHeader title="API Integrations" subtitle={PAGE_SUBTITLE} actions={addButton} />

      <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <ViewTabs active={view} count={items.length} />
        {view === "integrations" && anyConnected ? (
          <div className="flex flex-wrap items-center gap-2">
            <IntegrationBadge kind="connected">{connectedCount} connected</IntegrationBadge>
            {errorCount > 0 ? <IntegrationBadge kind="error">{errorCount} needs attention</IntegrationBadge> : null}
            {notConnectedCount > 0 ? (
              <IntegrationBadge kind="not_connected">{notConnectedCount} not connected</IntegrationBadge>
            ) : null}
          </div>
        ) : null}
      </div>

      <div
        id={VIEW_PANEL_ID}
        role="tabpanel"
        aria-labelledby={viewTabId(view)}
        className="flex min-w-0 flex-1 flex-col gap-4"
      >
        {notice ? (
          <div ref={noticeRef} tabIndex={-1} className="outline-none" aria-live="polite">
            <Alert tone="success" title={notice.title}>
              {notice.body}
            </Alert>
          </div>
        ) : null}

        {view === "spend" ? null : (
          <>
            {spendAlert ? (
              <Link
                href={spendAlert.href ?? "/admin/integrations?view=spend"}
                className="flex w-full items-start gap-3 rounded-sm bg-warning-subtle px-3.5 py-3 text-left outline-none focus-visible:shadow-focus-ring"
              >
                <Icon name="warning" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 break-words">
                  <span className="text-label text-warning-fg">{spendAlert.title}</span>
                  <span className="text-body-sm text-primary">{spendAlert.body}</span>
                </span>
              </Link>
            ) : null}
            {errored.map((i) => {
              const auth = i.lastErrorCode === "unauthorized" || i.lastErrorCode === "forbidden";
              return (
                // Figma "Alert/Anthropic rejected" (67:1935): the whole alert opens the provider panel.
                <button
                  key={i.key}
                  type="button"
                  onClick={() => setOpenKey(i.key)}
                  className="flex w-full cursor-pointer items-start gap-3 rounded-sm bg-danger-subtle px-3.5 py-3 text-left outline-none focus-visible:shadow-focus-ring"
                >
                  <Icon name="prohibit" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 break-words">
                    <span className="text-label text-danger-fg">
                      {auth ? `${i.name} rejected its key` : `${i.name} failed its last test`}
                    </span>
                    <span className="text-body-sm text-primary">
                      {`${i.usedBy.length > 0 ? `${listApps(i.usedBy)} can’t use it until it’s fixed. ` : ""}${
                        auth ? `Open ${i.name}, paste a new key and test it.` : `Open ${i.name} and test it again.`
                      }`}
                    </span>
                  </span>
                </button>
              );
            })}

            {!anyConnected ? (
              <>
                <EmptyState
                  icon="api/plugs-connected-accent-lg"
                  className="min-h-[300px] sm:py-[31px]"
                  title="No APIs connected yet"
                  body="Start with an AI model — LinkedIn OS, SEO OS and Carousel Maker need one to write. Add lead data, outreach and email APIs when your tools need them."
                  actions={addButton}
                />
                <section aria-labelledby="popular-heading" className="flex flex-col gap-4">
                  <h2 id="popular-heading" className="text-h3 text-primary">
                    Popular to start with
                  </h2>
                  <ul className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {POPULAR_PROVIDERS.map((p) => {
                      const def = PROVIDERS[p];
                      return (
                        <li key={p} className="flex flex-col items-start gap-3 rounded-lg bg-surface p-5">
                          <div className="flex w-full items-center gap-3">
                            <ProviderLogo initials={def.initials} tone={def.tone} size={40} />
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5 whitespace-nowrap">
                              <h3 className="truncate text-h3 text-primary">{def.name}</h3>
                              <p className="text-caption text-tertiary">{categoryLabel(def.category)}</p>
                            </div>
                          </div>
                          <p className="text-body-sm text-secondary">{def.pitch}</p>
                          <Button variant="secondary" size="sm" onClick={() => setOpenKey(p)} aria-label={`Connect ${def.name}`}>
                            <Icon name="api/plus-sm" size={16} />
                            Connect
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                  {!showAll ? (
                    <Button variant="ghost" size="sm" className="self-start" onClick={() => setShowAll(true)}>
                      Show all providers
                    </Button>
                  ) : null}
                </section>
              </>
            ) : null}

            {anyConnected || showAll ? (
              <div className="flex w-full flex-col gap-4">
                {CATEGORIES.map((cat) => {
                  const rows = items.filter((i) => i.category === cat);
                  if (cat !== "custom" && rows.length === 0) return null;
                  return (
                    <CategoryCard
                      key={cat}
                      category={cat}
                      connected={rows.filter((r) => r.status === "connected").length}
                      total={rows.length}
                      caption={cat === "custom" ? "APIs you added yourself" : undefined}
                      action={
                        cat === "lead_data" ? (
                          <Button variant="secondary" size="sm" onClick={() => setAdding({ category: "lead_data" })}>
                            <Icon name="api/plus-sm" size={16} />
                            Add lead source
                          </Button>
                        ) : undefined
                      }
                      footer={
                        cat === "custom" ? (
                          <Button variant="ghost" size="sm" onClick={() => setAdding({ category: "custom" })}>
                            <Icon name="api/plus-sm" size={16} />
                            Add custom API
                          </Button>
                        ) : undefined
                      }
                    >
                      {rows.map((item) => (
                        <ProviderRow
                          key={item.key}
                          item={item}
                          now={now}
                          audience="admin"
                          keyHint={item.keyHint}
                          showConnection={cat === "lead_data"}
                          onOpen={() => setOpenKey(item.key)}
                          action={<RowAction item={item} short={cat === "lead_data"} onOpen={() => setOpenKey(item.key)} />}
                        />
                      ))}
                    </CategoryCard>
                  );
                })}
              </div>
            ) : null}
          </>
        )}
      </div>

      {open && opensDialog(open) ? (
        <AddApiDialog
          key={open.key}
          edit={open.connected ? open : undefined}
          initialCategory={open.category}
          initialPreset={open.connected ? undefined : (open.provider as Preset)}
          onCancel={() => setOpenKey(null)}
          onDone={done}
          onDisconnect={open.connected ? () => setConfirmKey(open.key) : undefined}
        />
      ) : open ? (
        <ProviderDrawer
          key={open.key}
          item={open}
          now={now}
          onClose={() => setOpenKey(null)}
          onDisconnect={() => setConfirmKey(open.key)}
          onSaved={done}
        />
      ) : null}
      {confirming ? (
        <DisconnectDialog
          item={confirming}
          fallbackName={fallbackFor(confirming)}
          onCancel={() => setConfirmKey(null)}
          onDone={done}
        />
      ) : null}
      {adding ? <AddApiDialog initialCategory={adding.category} initialPreset={adding.preset} onCancel={() => setAdding(null)} onDone={done} /> : null}
    </>
  );
}

function RowAction({ item, onOpen, short }: { item: AdminIntegrationView; onOpen: () => void; /** Lead data: "Fix" (Figma LS01). */ short?: boolean }) {
  const common = "w-[100px] max-@4xl:w-auto";
  const stop = (e: React.MouseEvent) => {
    e.stopPropagation();
    onOpen();
  };
  if (!item.connected)
    return (
      <Button variant="primary" size="sm" className={common} onClick={stop} aria-label={`Connect ${item.name}`}>
        <Icon name="api/plus-sm-on-ink" size={16} />
        Connect
      </Button>
    );
  if (item.status === "error")
    return (
      <Button variant="primary" size="sm" className={common} onClick={stop} aria-label={`Fix key for ${item.name}`}>
        {short ? "Fix" : "Fix key"}
      </Button>
    );
  return (
    <Button variant="secondary" size="sm" className={cn(common)} onClick={stop} aria-label={`Manage ${item.name}`}>
      Manage
    </Button>
  );
}

function categoryLabel(c: Category) {
  return c === "ai_models" ? "AI models" : c === "lead_data" ? "Lead data" : c[0].toUpperCase() + c.slice(1);
}

function listApps(slugs: string[]) {
  const names = slugs.map(appName);
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
