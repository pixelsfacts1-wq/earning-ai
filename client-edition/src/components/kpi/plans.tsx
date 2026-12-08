"use client";

import { useState } from "react";
import { deletePlanAction, savePlanAction } from "@/app/kpi/actions";
import { Button } from "@/components/ui/button";
import { inr, parseAmount } from "@/lib/kpi/model";
import { PERIOD_LABEL, PLAN_PERIODS, defaultPlanName, periodRange, type PlanLite, type PlanPeriod } from "@/lib/kpi/plans";
import { Choice, ErrorText, IconBtn, Input, Modal, Select, TextArea, todayInput, useAction } from "./client-ui";
import type { TeamLite } from "./dialogs";
import { KpiIcon } from "./kpi-icon";


type Row = { key: number; label: string; amount: string };
const num = (v: string) => {
  const n = parseAmount(v);
  return n !== null && Number.isFinite(n) ? n : 0;
};
const money = (n: number) => (n ? String(n) : "");

/** Figma "KPI · 29 New plan (dialog)": goals for a date range, plus ads and other spends → gross profit. */
export function PlanButton({ plan, team, label, variant = "primary", size = "md" }: { plan?: PlanLite; team: TeamLite[]; label?: string; variant?: "primary" | "secondary" | "ghost"; size?: "md" | "sm" }) {
  const [open, setOpen] = useState(false);
  const [seed, setSeed] = useState(0);
  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={() => {
          setSeed((s) => s + 1);
          setOpen(true);
        }}
      >
        {plan ? null : <KpiIcon name="plus" size={16} />}
        {label ?? (plan ? "Edit" : "New plan")}
      </Button>
      {open ? <PlanDialog key={seed} plan={plan} team={team} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function PlanDialog({ plan, team, onClose }: { plan?: PlanLite; team: TeamLite[]; onClose: () => void }) {
  const { pending, error, run } = useAction();
  const del = useAction();
  const today = todayInput();
  const first = periodRange("month", today);
  const [period, setPeriod] = useState<PlanPeriod>(plan?.period ?? "month");
  const [from, setFrom] = useState(plan?.starts_on ?? first.from);
  const [to, setTo] = useState(plan?.ends_on ?? first.to);
  const [name, setName] = useState(plan?.name ?? defaultPlanName("month", first.from));
  const [named, setNamed] = useState(!!plan);
  const [sales, setSales] = useState(money(Number(plan?.sales_goal ?? 0)));
  const [appts, setAppts] = useState(plan ? String(plan.appointments_goal) : "");
  const [deals, setDeals] = useState(plan ? String(plan.deals_goal) : "");
  const [owner, setOwner] = useState(plan?.owner_id ?? "");
  const [ads, setAds] = useState(money(Number(plan?.ads_spend ?? 0)));
  const [rows, setRows] = useState<Row[]>(() => (plan?.other_spends.length ? plan.other_spends.map((s, i) => ({ key: i, label: s.label, amount: money(s.amount) })) : [{ key: 0, label: "", amount: "" }]));
  const [note, setNote] = useState(plan?.note ?? "");

  function pickPeriod(p: PlanPeriod) {
    setPeriod(p);
    const r = periodRange(p, today);
    setFrom(r.from);
    setTo(r.to);
    if (!named) setName(defaultPlanName(p, r.from));
  }
  const setRow = (key: number, patch: Partial<Row>) => setRows((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const salesN = num(sales);
  const adsN = num(ads);
  const otherN = rows.reduce((a, r) => a + num(r.amount), 0);
  const spend = adsN + otherN;
  const gross = salesN - spend;

  function save() {
    run(
      () =>
        savePlanAction({
          id: plan?.id ?? "",
          name,
          period,
          starts_on: from,
          ends_on: to,
          sales_goal: sales,
          appointments_goal: appts,
          deals_goal: deals,
          ads_spend: ads,
          other_spends: rows.map((r) => ({ label: r.label, amount: r.amount })),
          owner_id: owner,
          note,
        }),
      onClose,
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      width={560}
      title={plan ? "Edit plan" : "New plan"}
      subtitle="Goals KPI Tracker will measure between two dates"
      footer={
        <>
          {plan ? (
            <Button
              variant="danger-ghost"
              disabled={del.pending}
              onClick={() => {
                if (window.confirm(`Delete the plan "${plan.name}"? This can't be undone.`)) del.run(() => deletePlanAction(plan.id), onClose);
              }}
            >
              {del.pending ? "Deleting…" : "Delete plan"}
            </Button>
          ) : null}
          <span className="flex-1" />
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={pending || !name.trim() || !from || !to} onClick={save}>
            <KpiIcon name="check" size={16} />
            {pending ? "Saving…" : "Save plan"}
          </Button>
        </>
      }
    >
      <Choice label="Plan for" tone="success" value={period} onChange={pickPeriod} options={PLAN_PERIODS.map((p) => ({ value: p, label: PERIOD_LABEL[p] }))} />
      <Input
        label="Plan name"
        value={name}
        maxLength={120}
        placeholder="Diwali push"
        onChange={(e) => {
          setName(e.target.value);
          setNamed(true);
        }}
      />
      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <Input label="From" type="date" icon="calendar-blank" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input label="To" type="date" icon="calendar-blank" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <Input label="Sales amount (₹)" inputMode="decimal" placeholder="12,00,000 or 12L" value={sales} onChange={(e) => setSales(e.target.value)} />
        <Input label="Appointments goal" inputMode="numeric" placeholder="60" value={appts} onChange={(e) => setAppts(e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <Input label="Sales goal (deals won)" inputMode="numeric" placeholder="25" value={deals} onChange={(e) => setDeals(e.target.value)} />
        <Select label="Whose plan" value={owner} onChange={(e) => setOwner(e.target.value)} options={[{ value: "", label: "Whole team" }, ...team.map((t) => ({ value: t.id, label: t.full_name || t.email }))]} />
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-label-sm text-secondary">Spends in this plan</legend>
        <Input label="Ads spend (₹) · Meta, Google, IndiaMART" inputMode="decimal" placeholder="1,00,000" value={ads} onChange={(e) => setAds(e.target.value)} />
        {rows.map((r, i) => (
          <div key={r.key} className="flex items-end gap-3">
            <Input className="flex-1" label="Other spend" placeholder="Trade show stall" maxLength={80} value={r.label} onChange={(e) => setRow(r.key, { label: e.target.value })} />
            <Input className="w-40 max-sm:w-28" label="Amount (₹)" inputMode="decimal" placeholder="20,000" value={r.amount} onChange={(e) => setRow(r.key, { amount: e.target.value })} />
            <IconBtn
              icon="x"
              label={`Remove ${r.label || `other spend ${i + 1}`}`}
              className="mb-1.5"
              onClick={() => setRows((xs) => (xs.length === 1 ? [{ key: r.key + 1, label: "", amount: "" }] : xs.filter((x) => x.key !== r.key)))}
            />
          </div>
        ))}
        {rows.length < 20 ? (
          <Button variant="secondary" className="w-fit" onClick={() => setRows((xs) => [...xs, { key: Math.max(...xs.map((x) => x.key)) + 1, label: "", amount: "" }])}>
            <KpiIcon name="plus" size={16} />
            Add other spend
          </Button>
        ) : null}
      </fieldset>

      <div className="flex flex-col gap-1.5 rounded-md bg-subtle px-4 py-3.5 text-body-sm" aria-live="polite">
        <Line label="Sales amount goal" value={inr(salesN)} />
        <Line label="− Ads spend" value={inr(adsN)} />
        <Line label="− Other spends" value={inr(otherN)} />
        <hr className="my-1 border-0 border-t border-line" />
        <Line label="Gross profit goal" value={inr(gross)} strong danger={gross < 0} />
        <p className="text-caption text-tertiary">{spend > 0 && salesN > 0 ? `Return on spend ${(salesN / spend).toFixed(1)}× · Spend is ${((spend / salesN) * 100).toFixed(1)}% of sales` : "Add a sales amount and spends to see the return on spend."}</p>
      </div>

      <TextArea label="Note (optional)" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="flex items-center gap-2.5 rounded-sm bg-success-subtle p-3 text-body-sm text-success-fg">
        <KpiIcon name="check" size={18} />
        <p>Counts payments received, appointments booked and leads marked Won between these dates. You can update spends any time while the plan runs. Shows on the Dashboard.</p>
      </div>
      <ErrorText>{error ?? del.error}</ErrorText>
    </Modal>
  );
}

function Line({ label, value, strong, danger }: { label: string; value: string; strong?: boolean; danger?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <span className={strong ? "text-label text-primary" : "text-secondary"}>{label}</span>
      <span className={`tabular-nums ${strong ? "text-label" : "text-label-sm"} ${danger ? "text-danger-fg" : "text-primary"}`}>{value}</span>
    </div>
  );
}
