"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveBudgetsAction, type BudgetsInput } from "@/app/admin/integrations/spend/actions";
import { PageHeader } from "@/components/app/page-header";
import type { AvatarTone } from "@/components/app/avatar";
import { FieldBox, TextInput, Toggle } from "@/components/integrations/form";
import { ViewTabs } from "@/components/integrations/view-tabs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";
import { usd, usdAmount, usdUnit } from "@/lib/spend/format";
import type { BudgetsView } from "@/lib/spend/views";
import { Breadcrumb, Meter } from "./spend-ui";

/**
 * Figma "Spend / Budgets & alerts" (87:5803). One form: Save changes writes everything at once
 * (saveBudgetsAction), Cancel restores what is saved. Caps and unit prices edit inline.
 */

type CapDraft = BudgetsView["caps"][number] & { tempId: string };
type PriceDraft = BudgetsView["prices"][number] & { edited: boolean };

const ORD = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
const RECIPIENT_TONES: AvatarTone[] = ["cobalt", "sky", "warning", "danger", "ink"];

function parseMoney(v: string): number | null | "invalid" {
  const t = v.replace(/[$,\s]/g, "");
  if (!t) return null;
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return "invalid";
  const n = Number(t);
  return n > 0 && n <= 1_000_000 ? n : "invalid";
}

function initial(view: BudgetsView) {
  return {
    budget: view.settings.budgetUsd ? usd(view.settings.budgetUsd) : "",
    resetDay: view.settings.resetDay,
    defaultAction: view.settings.defaultAction,
    thresholds: view.settings.thresholds,
    extraThresholds: view.settings.thresholds.filter((t) => ![50, 80, 100].includes(t)),
    recipients: view.admins.filter((a) => a.checked).map((a) => a.id),
    emailAlerts: view.settings.emailAlerts,
    inappAlerts: view.settings.inappAlerts,
    caps: view.caps.map((c) => ({ ...c, tempId: c.id })) as CapDraft[],
    prices: view.prices.map((p) => ({ ...p, edited: false })) as PriceDraft[],
  };
}

export function BudgetsForm({ view, count, initialCap }: { view: BudgetsView; count: number; initialCap: string | null }) {
  const router = useRouter();
  const [s, setS] = useState(() => initial(view));
  // ?cap=api:<id> / app:<slug> from "Set cap" / "Edit cap": open that cap (edit it, or add it).
  const capFromUrl = initialCap ? initialCap.split(":") : null;
  const capFound = capFromUrl
    ? view.caps.find((c) => (capFromUrl[0] === "api" ? c.integrationId === capFromUrl[1] && !c.appSlug : c.appSlug === capFromUrl[1] && !c.integrationId))
    : undefined;
  const [editingCap, setEditingCap] = useState<string | null>(capFound?.id ?? null);
  const [adding, setAdding] = useState<{ target: string; amount: string; action: "warn" | "pause" } | null>(
    initialCap && !capFound && view.capTargets.some((t) => t.value === initialCap) ? { target: initialCap, amount: "", action: "warn" } : null,
  );
  // After a save, router.refresh() delivers new props: restart from the saved state.
  // Only after our own save: other re-renders must not wipe unsaved edits.
  const [shown, setShown] = useState(view);
  const [resetOnRefresh, setResetOnRefresh] = useState(false);
  if (shown !== view) {
    setShown(view);
    if (resetOnRefresh) {
      setResetOnRefresh(false);
      setS(initial(view));
    }
  }
  const [editingPrice, setEditingPrice] = useState<string | null>(null);
  const [newThreshold, setNewThreshold] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const noticeRef = useRef<HTMLDivElement>(null);
  const budgetId = useId();
  const resetId = useId();

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  const budgetParsed = parseMoney(s.budget);
  const budgetNum = typeof budgetParsed === "number" ? budgetParsed : null;
  const usedPct = budgetNum ? (view.period.spent / budgetNum) * 100 : null;
  const firstThreshold = [...s.thresholds].sort((a, b) => a - b)[0] ?? 80;

  const chips = useMemo(() => [...new Set([50, 80, 100, ...s.extraThresholds])].sort((a, b) => a - b), [s.extraThresholds]);
  const usedTargets = new Set(s.caps.map((c) => (c.integrationId && !c.appSlug ? `api:${c.integrationId}` : c.appSlug && !c.integrationId ? `app:${c.appSlug}` : `pair:${c.integrationId}:${c.appSlug}`)));

  function toggleThreshold(t: number) {
    setS((p) => {
      const on = p.thresholds.includes(t);
      if (on && p.thresholds.length === 1) return p; // at least one threshold
      return { ...p, thresholds: on ? p.thresholds.filter((x) => x !== t) : [...p.thresholds, t].sort((a, b) => a - b) };
    });
  }

  function addThreshold() {
    const n = Number(newThreshold);
    if (!Number.isInteger(n) || n < 1 || n > 200) return setNotice({ tone: "danger", text: "A threshold is a whole percent from 1 to 200." });
    setS((p) => ({ ...p, extraThresholds: [...new Set([...p.extraThresholds, n])], thresholds: p.thresholds.includes(n) || p.thresholds.length >= 6 ? p.thresholds : [...p.thresholds, n].sort((a, b) => a - b) }));
    setNewThreshold(null);
  }

  function save() {
    if (budgetParsed === "invalid") return setNotice({ tone: "danger", text: "Enter the monthly budget as a dollar amount, like 600 or 600.00 — or leave it empty for no budget." });
    if (adding) return setNotice({ tone: "danger", text: "Finish adding the cap (Add) or cancel it first." });
    const input: BudgetsInput = {
      budgetUsd: budgetParsed,
      resetDay: s.resetDay,
      defaultAction: s.defaultAction,
      thresholds: s.thresholds,
      recipients: s.recipients,
      emailAlerts: s.emailAlerts,
      inappAlerts: s.inappAlerts,
      caps: s.caps.map((c) => ({ id: c.id || undefined, integrationId: c.integrationId, appSlug: c.appSlug, amountUsd: c.amountUsd, action: c.action })),
      prices: s.prices.filter((p) => p.edited).map((p) => ({ key: p.key, usd: p.usd, note: p.note })),
    };
    start(async () => {
      const res = await saveBudgetsAction(input);
      if (res.ok) {
        setNotice({ tone: "success", text: "Saved. New limits apply to gateway calls within 30 seconds." });
        setEditingCap(null);
        setEditingPrice(null);
        setResetOnRefresh(true);
        router.refresh();
      } else {
        setNotice({
          tone: "danger",
          text: res.error === "rate_limited" ? "Too many saves in a minute. Wait a minute and try again." : res.error === "invalid" ? (res.message ?? "Check the values and try again.") : "Something went wrong and nothing was saved. Try again.",
        });
      }
    });
  }

  function cancel() {
    setS(initial(view));
    setEditingCap(null);
    setAdding(null);
    setEditingPrice(null);
    setNewThreshold(null);
    setNotice(null);
  }

  return (
    <>
      <PageHeader
        eyebrow={<Breadcrumb items={[{ label: "API Integrations", href: "/admin/integrations" }, { label: "Spend", href: "/admin/integrations?view=spend" }, { label: "Budgets & alerts" }]} />}
        title="Budgets & alerts"
        subtitle="Set how much the workspace can spend each month and what happens when a limit is reached."
        actions={
          <>
            <Button variant="secondary" onClick={cancel} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save} disabled={pending} aria-busy={pending}>
              <Icon name="api/check-on-ink" />
              {pending ? "Saving…" : "Save changes"}
            </Button>
          </>
        }
      />
      <div className="flex w-full flex-wrap items-center gap-3">
        <ViewTabs active="spend" count={count} />
      </div>
      {notice ? (
        <div ref={noticeRef} tabIndex={-1} className="outline-none" aria-live="polite">
          <Alert tone={notice.tone}>{notice.text}</Alert>
        </div>
      ) : null}

      <div className="grid grid-cols-[minmax(0,1fr)_360px] items-start gap-4 max-[1180px]:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Workspace budget */}
          <Section title="Workspace budget" caption="All APIs and all tools combined, in US dollars (providers bill in USD).">
            <div className="flex gap-4 pt-1 pb-4 max-sm:flex-col">
              <FieldBox id={budgetId} label="Monthly budget (USD)" invalid={budgetParsed === "invalid"}>
                <TextInput
                  id={budgetId}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="No budget"
                  value={s.budget}
                  aria-invalid={budgetParsed === "invalid" || undefined}
                  onChange={(e) => setS((p) => ({ ...p, budget: e.target.value }))}
                  onBlur={() => {
                    const v = parseMoney(s.budget);
                    if (typeof v === "number") setS((p) => ({ ...p, budget: usd(v) }));
                  }}
                />
              </FieldBox>
              <FieldBox id={resetId} label="Resets on" trailing="spend/caret-down-tertiary">
                <select id={resetId} value={s.resetDay} onChange={(e) => setS((p) => ({ ...p, resetDay: Number(e.target.value) }))} className="h-5 min-w-0 flex-1 cursor-pointer appearance-none bg-transparent text-body text-primary outline-none">
                  {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      {ORD(d)} of every month
                    </option>
                  ))}
                </select>
              </FieldBox>
            </div>
            <div className="flex flex-col gap-2 border-t border-line pt-3">
              <div className="flex items-center gap-2 text-label-sm">
                <span className="min-w-0 flex-1 text-secondary">This month</span>
                <span className="whitespace-nowrap text-primary">
                  {view.period.spentLabel}
                  {budgetNum ? ` of ${usdAmount(budgetNum)} · ${Math.round(usedPct ?? 0)}%` : " · no budget"}
                </span>
              </div>
              <Meter pct={usedPct ?? 0} color={usedPct !== null && usedPct >= firstThreshold ? "bg-warning-fg" : "bg-ink"} label="Workspace budget used" />
              <p className="text-caption text-tertiary">{view.period.forecastNote}</p>
            </div>
          </Section>

          {/* Alerts */}
          <Section title="Alerts" caption="Who hears about it and when. Spend alerts only go to admins.">
            <div className="flex flex-col gap-2 border-t border-line py-3">
              <p id="alert-at" className="text-label-sm text-secondary">
                Alert at
              </p>
              <div role="group" aria-labelledby="alert-at" className="flex flex-wrap items-center gap-2">
                {chips.map((t) => {
                  const on = s.thresholds.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleThreshold(t)}
                      className={cn(
                        "flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-label-sm outline-none transition-colors duration-150 focus-visible:shadow-focus-ring",
                        on ? "bg-accent-subtle text-accent-fg" : "border border-line bg-surface text-primary hover:bg-subtle",
                      )}
                    >
                      {on ? <Icon name="spend/check-accent" size={14} /> : null}
                      {t}%
                    </button>
                  );
                })}
                {newThreshold === null ? (
                  <button type="button" onClick={() => setNewThreshold("")} className="flex cursor-pointer items-center gap-1.5 rounded-full bg-subtle px-3 py-1.5 text-label-sm text-secondary outline-none hover:bg-hover focus-visible:shadow-focus-ring">
                    <Icon name="spend/plus-secondary" size={14} />
                    Add threshold
                  </button>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <label className="sr-only" htmlFor="new-threshold">
                      New threshold (percent)
                    </label>
                    <input
                      id="new-threshold"
                      autoFocus
                      inputMode="numeric"
                      value={newThreshold}
                      onChange={(e) => setNewThreshold(e.target.value.replace(/\D/g, "").slice(0, 3))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addThreshold();
                        } else if (e.key === "Escape") setNewThreshold(null);
                      }}
                      placeholder="90"
                      className="h-7 w-16 rounded-full border border-line-strong px-3 text-label-sm text-primary outline-none focus:border-accent focus:shadow-focus-accent"
                    />
                    <span className="text-label-sm text-secondary">%</span>
                    <Button size="sm" variant="secondary" onClick={addThreshold}>
                      Add
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setNewThreshold(null)}>
                      Cancel
                    </Button>
                  </span>
                )}
              </div>
              <p className="text-caption text-tertiary">Each threshold alerts once per month per budget or cap.</p>
            </div>

            <fieldset className="flex flex-col gap-2 border-t border-line py-3">
              <legend className="float-left mb-2 text-label-sm text-secondary">Send alerts to</legend>
              <div className="clear-both" />
              {view.admins.map((a, i) => {
                const checked = s.recipients.includes(a.id);
                return (
                  <label key={a.id} className="flex cursor-pointer items-center gap-3 py-1">
                    <span className="relative flex size-[18px] shrink-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setS((p) => ({ ...p, recipients: checked ? p.recipients.filter((x) => x !== a.id) : [...p.recipients, a.id] }))}
                        className="peer size-[18px] cursor-pointer appearance-none rounded-xs border border-line-strong bg-surface outline-none checked:border-ink checked:bg-ink focus-visible:shadow-focus-ring"
                      />
                      <Icon name="spend/check-on-ink-sm" size={14} className="pointer-events-none absolute top-0.5 left-0.5 hidden peer-checked:block" />
                    </span>
                    <span aria-hidden className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] leading-4 font-medium", toneBg(a.you ? "lime" : RECIPIENT_TONES[i % RECIPIENT_TONES.length]))}>
                      {a.initials}
                    </span>
                    <span className="truncate text-label text-primary">{a.name}</span>
                    <span className="text-caption whitespace-nowrap text-tertiary">{a.you ? "Admin · you" : "Admin"}</span>
                  </label>
                );
              })}
            </fieldset>

            <div className="flex flex-col gap-2 border-t border-line pt-3">
              <p className="text-label-sm text-secondary">Channels</p>
              <Channel title="Email" caption={view.emailReady ? "Sent to each admin’s login email through your Resend integration" : view.resendConnected ? "Needs SPEND_ALERTS_FROM on the server; until then alerts are in-app only" : "Connect Resend in API Integrations to email alerts; until then they are in-app only"}>
                <Toggle checked={s.emailAlerts} onChange={(v) => setS((p) => ({ ...p, emailAlerts: v }))} label="Email alerts" />
              </Channel>
              <Channel title="In-app" caption="Bell in the top bar + banner on API Integrations">
                <Toggle checked={s.inappAlerts} onChange={(v) => setS((p) => ({ ...p, inappAlerts: v }))} label="In-app alerts" />
              </Channel>
              <Channel title="Slack" caption="Post to a channel through Composio · coming soon">
                <Toggle checked={false} onChange={() => undefined} label="Slack alerts (coming soon)" disabled />
              </Channel>
            </div>
          </Section>

          {/* When a limit is reached */}
          <Section title="When a limit is reached" caption="Default for the workspace budget. Each cap below can override it.">
            <div role="radiogroup" aria-label="When the workspace budget is reached" className="flex gap-4 pt-1 max-sm:flex-col">
              {(
                [
                  ["warn", "Warn only", "Tools keep working. Admins get an alert at each threshold, including 100%."],
                  ["pause", "Pause usage", "Stop new calls through Earning AI for every tool until the budget resets or an admin raises it."],
                ] as const
              ).map(([value, title, desc]) => {
                const on = s.defaultAction === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setS((p) => ({ ...p, defaultAction: value }))}
                    onKeyDown={(e) => {
                      if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) {
                        e.preventDefault();
                        setS((p) => ({ ...p, defaultAction: p.defaultAction === "warn" ? "pause" : "warn" }));
                        (e.currentTarget.parentElement?.querySelector(`[aria-checked="false"]`) as HTMLElement | null)?.focus();
                      }
                    }}
                    tabIndex={on ? 0 : -1}
                    className={cn(
                      "flex min-w-0 flex-1 cursor-pointer items-start gap-3.5 rounded-lg p-4 text-left outline-none transition-colors duration-150 focus-visible:shadow-focus-ring",
                      on ? "border-2 border-accent bg-accent-subtle" : "border border-line bg-surface hover:bg-subtle",
                    )}
                  >
                    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-sm", on ? "bg-accent" : "bg-subtle")}>
                      <Icon name={on ? "spend/squares-four-on-accent" : "spend/squares-four"} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-label text-primary">{title}</span>
                      <span className="text-body-sm text-secondary">{desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Section>

          {/* Caps */}
          <section id="caps" aria-labelledby="caps-heading" className="@container flex scroll-mt-4 flex-col rounded-md bg-surface px-4 pb-4">
            <div className="flex items-center gap-2 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <h2 id="caps-heading" className="text-h3 text-primary">
                  Caps per API and tool
                </h2>
                <p className="text-caption text-tertiary">Optional. A cap stops one API or one tool from using up the whole budget.</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setAdding({ target: view.capTargets.find((t) => !usedTargets.has(t.value))?.value ?? "", amount: "", action: "warn" })} disabled={Boolean(adding)}>
                <Icon name="api/plus-sm" size={16} />
                Add cap
              </Button>
            </div>
            <div role="table" aria-label="Caps" className="flex flex-col">
              <div role="row" className="flex items-center gap-4 py-2 text-label-sm whitespace-nowrap text-tertiary">
                <span role="columnheader" className="min-w-0 flex-1">Applies to</span>
                <span role="columnheader" className="w-24 shrink-0 text-right">Monthly cap</span>
                <span role="columnheader" className="w-50 shrink-0 @max-[640px]:hidden">Used this month</span>
                <span role="columnheader" className="w-28 shrink-0 @max-[480px]:hidden">At cap</span>
                <span role="columnheader" className="w-14 shrink-0"><span className="sr-only">Actions</span></span>
              </div>
              {s.caps.length === 0 && !adding ? <p className="border-t border-line py-3 text-body-sm text-secondary">No caps yet. The workspace budget is the only limit.</p> : null}
              {s.caps.map((c) =>
                editingCap === c.tempId ? (
                  <CapEditor
                    key={c.tempId}
                    name={c.name}
                    sub={c.sub}
                    amount={c.amountUsd}
                    action={c.action}
                    onDone={(amount, action) => {
                      setS((p) => ({ ...p, caps: p.caps.map((x) => (x.tempId === c.tempId ? { ...x, amountUsd: amount, action } : x)) }));
                      setEditingCap(null);
                    }}
                    onRemove={() => {
                      setS((p) => ({ ...p, caps: p.caps.filter((x) => x.tempId !== c.tempId) }));
                      setEditingCap(null);
                    }}
                    onCancel={() => setEditingCap(null)}
                  />
                ) : (
                  <CapRow key={c.tempId} cap={c} firstThreshold={firstThreshold} onEdit={() => setEditingCap(c.tempId)} />
                ),
              )}
              {adding ? (
                <NewCap
                  draft={adding}
                  targets={view.capTargets.filter((t) => !usedTargets.has(t.value))}
                  onChange={setAdding}
                  onCancel={() => setAdding(null)}
                  onAdd={(amount) => {
                    const t = view.capTargets.find((x) => x.value === adding.target);
                    if (!t) return;
                    const [kind, value] = adding.target.split(":");
                    setS((p) => ({
                      ...p,
                      caps: [
                        ...p.caps,
                        { id: "", tempId: `new-${Date.now()}`, integrationId: kind === "api" ? value : null, appSlug: kind === "app" ? (value as CapDraft["appSlug"]) : null, name: t.label, sub: kind === "api" ? "API · new cap" : "Tool · all its APIs", amountUsd: amount, action: adding.action, spend: 0 },
                      ],
                    }));
                    setAdding(null);
                  }}
                />
              ) : null}
            </div>
            <p className="border-t border-line pt-3 text-caption text-tertiary">“Pause” blocks that tool’s or API’s calls through Earning AI until {view.period.resetLabel} or until you raise the cap. Spend is checked every 30 seconds, so a busy tool can go slightly over.</p>
          </section>

          {/* Unit prices */}
          <section id="unit-prices" aria-labelledby="prices-heading" className="flex scroll-mt-4 flex-col rounded-md bg-surface px-4 pb-4">
            <div className="flex flex-col gap-0.5 py-3">
              <h2 id="prices-heading" className="text-h3 text-primary">
                Unit prices for estimates
              </h2>
              <p className="text-caption text-tertiary">Used when a provider doesn’t report cost. Shown as “Estimated” everywhere.</p>
            </div>
            {s.prices.map((p) =>
              editingPrice === p.key ? (
                <PriceEditor
                  key={p.key}
                  price={p}
                  onDone={(v, note) => {
                    setS((prev) => ({ ...prev, prices: prev.prices.map((x) => (x.key === p.key ? { ...x, usd: v, note, sub: note || x.sub, edited: true, isDefault: false } : x)) }));
                    setEditingPrice(null);
                  }}
                  onCancel={() => setEditingPrice(null)}
                />
              ) : (
                <div key={p.key} className="flex items-center gap-4 border-t border-line py-2.5">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <p className="truncate text-label text-primary">{p.name}</p>
                    <p className="truncate text-caption text-tertiary">{p.sub}</p>
                  </div>
                  <p className="font-mono text-mono-sm whitespace-nowrap text-primary">
                    {usdUnit(p.usd)} per {p.unit}
                  </p>
                  <Button size="sm" variant="ghost" onClick={() => setEditingPrice(p.key)} aria-label={`Edit ${p.name} unit price`}>
                    Edit
                  </Button>
                </div>
              ),
            )}
          </section>
        </div>

        {/* Aside */}
        <aside className="flex min-w-0 flex-col gap-4">
          <Section title="Right now" caption={view.period.label}>
            {(
              [
                ["Workspace budget", view.rightNow.budget, false],
                ["Caps near the limit", view.rightNow.near, view.rightNow.nearWarn],
                ["Paused right now", view.rightNow.paused, false],
                ["Alerts sent this month", view.rightNow.alerts, false],
              ] as const
            ).map(([k, v, warn]) => (
              <div key={k} className="flex items-center gap-2 border-t border-line py-2.5">
                <span className="min-w-0 flex-1 text-body-sm text-secondary">{k}</span>
                <span className={cn("text-right text-label-sm", warn ? "text-warning-fg" : "text-primary")}>{v}</span>
              </div>
            ))}
          </Section>
          <Section title="What admins receive" caption={s.emailAlerts && view.emailReady ? "Email and in-app, at each threshold" : "In-app, at each threshold"}>
            <div className="flex flex-col items-start gap-1.5 rounded-sm bg-subtle p-3">
              <p className="text-label-sm text-tertiary">Earning AI · Spend alert</p>
              <p className="text-label text-primary">{view.preview.title}</p>
              <p className="text-body-sm text-secondary">{view.preview.body}</p>
              <span aria-hidden className="mt-0 flex h-8 items-center rounded-full bg-ink px-3 text-label-sm text-on-ink">
                Review budgets
              </span>
            </div>
            <p className="pt-3 text-caption text-tertiary">Members never see amounts. If a tool is paused they see a short notice asking them to contact an admin.</p>
          </Section>
        </aside>
      </div>
    </>
  );
}

function toneBg(t: AvatarTone) {
  return { lime: "bg-lime text-on-lime", cobalt: "bg-accent-subtle text-accent-fg", sky: "bg-sky-subtle text-sky-fg", warning: "bg-warning-subtle text-warning-fg", danger: "bg-danger-subtle text-danger-fg", ink: "bg-ink text-on-ink" }[t];
}

function Section({ title, caption, children }: { title: string; caption?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col rounded-md bg-surface px-4 pb-4">
      <div className="flex flex-col gap-0.5 py-3">
        <h2 id={id} className="text-h3 text-primary">
          {title}
        </h2>
        {caption ? <p className="text-caption text-tertiary">{caption}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Channel({ title, caption, children }: { title: string; caption: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-1">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-label text-primary">{title}</p>
        <p className="text-caption text-tertiary">{caption}</p>
      </div>
      {children}
    </div>
  );
}

function ActionBadge({ action }: { action: "warn" | "pause" }) {
  return <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-label-sm whitespace-nowrap", action === "pause" ? "bg-warning-subtle text-warning-fg" : "bg-neutral-subtle text-neutral-fg")}>{action === "pause" ? "Pause" : "Warn only"}</span>;
}

function CapRow({ cap, firstThreshold, onEdit }: { cap: CapDraft; firstThreshold: number; onEdit: () => void }) {
  const pct = (cap.spend / cap.amountUsd) * 100;
  const warn = pct >= firstThreshold;
  return (
    <div role="row" className="flex items-center gap-4 border-t border-line py-2.5">
      <span role="cell" className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-label text-primary">{cap.name}</span>
        <span className="truncate text-caption text-tertiary">{cap.sub}</span>
      </span>
      <span role="cell" className="w-24 shrink-0 text-right text-label text-primary">{usdAmount(cap.amountUsd)}</span>
      <span role="cell" className="flex w-50 shrink-0 flex-col gap-1.5 @max-[640px]:hidden">
        <Meter pct={pct} color={warn ? "bg-warning-fg" : "bg-ink"} />
        <span className={cn("text-caption", warn ? "text-warning-fg" : "text-secondary")}>
          {usd(cap.spend)} · {Math.round(pct)}%
        </span>
      </span>
      <span role="cell" className="w-28 shrink-0 @max-[480px]:hidden">
        <ActionBadge action={cap.action} />
      </span>
      <span role="cell" className="w-14 shrink-0">
        <Button size="sm" variant="ghost" onClick={onEdit} aria-label={`Edit cap for ${cap.name}`}>
          Edit
        </Button>
      </span>
    </div>
  );
}

function ActionSelect({ value, onChange, id }: { value: "warn" | "pause"; onChange: (v: "warn" | "pause") => void; id: string }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value === "pause" ? "pause" : "warn")} className="h-8 cursor-pointer rounded-full border border-line-strong bg-surface px-3 text-label-sm text-primary outline-none focus:border-accent focus:shadow-focus-accent">
      <option value="warn">Warn only</option>
      <option value="pause">Pause usage</option>
    </select>
  );
}

function AmountInput({ id, value, onChange, invalid, label }: { id: string; value: string; onChange: (v: string) => void; invalid: boolean; label: string }) {
  return (
    <span className={cn("flex h-8 w-28 items-center gap-1 rounded-full border bg-surface px-3", invalid ? "border-danger-fg" : "border-line-strong focus-within:border-accent focus-within:shadow-focus-accent")}>
      <span aria-hidden className="text-label-sm text-tertiary">$</span>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input id={id} inputMode="decimal" autoFocus value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined} className="min-w-0 flex-1 bg-transparent text-label-sm text-primary outline-none" />
    </span>
  );
}

function CapEditor({ name, sub, amount, action, onDone, onRemove, onCancel }: { name: string; sub: string; amount: number; action: "warn" | "pause"; onDone: (a: number, act: "warn" | "pause") => void; onRemove: () => void; onCancel: () => void }) {
  const [v, setV] = useState(String(amount));
  const [act, setAct] = useState(action);
  const id = useId();
  const parsed = parseMoney(v);
  const bad = typeof parsed !== "number";
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line bg-subtle px-2 py-2.5">
      <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
        <span className="truncate text-label text-primary">{name}</span>
        <span className="truncate text-caption text-tertiary">{sub}</span>
      </span>
      <AmountInput id={id} value={v} onChange={setV} invalid={bad && v !== ""} label={`Monthly cap for ${name} (USD)`} />
      <ActionSelect id={`${id}-a`} value={act} onChange={setAct} />
      <Button size="sm" variant="primary" disabled={bad} onClick={() => typeof parsed === "number" && onDone(parsed, act)}>
        Done
      </Button>
      <Button size="sm" variant="danger-ghost" onClick={onRemove}>
        Remove
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

function NewCap({ draft, targets, onChange, onAdd, onCancel }: { draft: { target: string; amount: string; action: "warn" | "pause" }; targets: Array<{ value: string; label: string; group: string }>; onChange: (d: { target: string; amount: string; action: "warn" | "pause" }) => void; onAdd: (amount: number) => void; onCancel: () => void }) {
  const id = useId();
  const parsed = parseMoney(draft.amount);
  const bad = typeof parsed !== "number";
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line bg-subtle px-2 py-2.5">
      <label htmlFor={`${id}-t`} className="sr-only">
        Applies to
      </label>
      <select id={`${id}-t`} value={draft.target} onChange={(e) => onChange({ ...draft, target: e.target.value })} className="h-8 min-w-0 flex-1 basis-40 cursor-pointer rounded-full border border-line-strong bg-surface px-3 text-label-sm text-primary outline-none focus:border-accent focus:shadow-focus-accent">
        {targets.length === 0 ? <option value="">Every API and tool has a cap</option> : null}
        {(["API", "Tool"] as const).map((g) => (
          <optgroup key={g} label={g === "API" ? "API (all tools)" : "Tool (all its APIs)"}>
            {targets
              .filter((t) => t.group === g)
              .map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <AmountInput id={id} value={draft.amount} onChange={(v) => onChange({ ...draft, amount: v })} invalid={bad && draft.amount !== ""} label="Monthly cap (USD)" />
      <ActionSelect id={`${id}-a`} value={draft.action} onChange={(a) => onChange({ ...draft, action: a })} />
      <Button size="sm" variant="primary" disabled={bad || !draft.target} onClick={() => typeof parsed === "number" && onAdd(parsed)}>
        Add
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

function PriceEditor({ price, onDone, onCancel }: { price: PriceDraft; onDone: (v: number, note: string | null) => void; onCancel: () => void }) {
  const [v, setV] = useState(String(price.usd));
  const [note, setNote] = useState(price.note ?? "");
  const id = useId();
  const n = Number(v.replace(/[$,\s]/g, ""));
  const bad = !/^\$?\s*\d+(\.\d{1,6})?$/.test(v.trim()) || !(n >= 0 && n <= 100);
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line bg-subtle px-2 py-2.5">
      <span className="min-w-0 flex-1 basis-32 truncate text-label text-primary">{price.name}</span>
      <span className={cn("flex h-8 w-36 items-center gap-1 rounded-full border bg-surface px-3", bad ? "border-danger-fg" : "border-line-strong focus-within:border-accent focus-within:shadow-focus-accent")}>
        <span aria-hidden className="text-label-sm text-tertiary">$</span>
        <label htmlFor={id} className="sr-only">
          {price.name} price per {price.unit} (USD)
        </label>
        <input id={id} autoFocus inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} aria-invalid={bad || undefined} className="min-w-0 flex-1 bg-transparent font-mono text-mono-sm text-primary outline-none" />
        <span aria-hidden className="text-caption whitespace-nowrap text-tertiary">/ {price.unit}</span>
      </span>
      <label htmlFor={`${id}-n`} className="sr-only">
        Note (optional)
      </label>
      <input id={`${id}-n`} value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} placeholder="Note, e.g. your plan ÷ actions" className="h-8 min-w-0 flex-1 basis-40 rounded-full border border-line-strong bg-surface px-3 text-label-sm text-primary outline-none placeholder:text-tertiary focus:border-accent focus:shadow-focus-accent" />
      <Button size="sm" variant="primary" disabled={bad} onClick={() => onDone(Math.round(n * 1e6) / 1e6, note.trim() || null)}>
        Done
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

