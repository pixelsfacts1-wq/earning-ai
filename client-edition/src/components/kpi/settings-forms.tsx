"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { deleteTemplateAction, saveTemplateAction, updateSettingsAction } from "@/app/kpi/actions";
import type { MonthlyTargets } from "@/lib/kpi/model";
import { ErrorText, Input, Modal, Select, TextArea, useAction } from "./client-ui";
import { KpiIcon } from "./kpi-icon";

/** Figma 10 · Settings → Monthly targets. */
export function TargetsForm({ months, initial, canEdit }: { months: { value: string; label: string }[]; initial: Record<string, MonthlyTargets>; canEdit: boolean }) {
  const [ym, setYm] = useState(months[0].value);
  const [t, setT] = useState<Record<string, MonthlyTargets>>(initial);
  const [saved, setSaved] = useState(false);
  const { pending, error, run } = useAction();
  const cur = t[ym] ?? {};
  const set = (k: keyof MonthlyTargets) => (e: { target: { value: string } }) => {
    setSaved(false);
    setT((s) => ({ ...s, [ym]: { ...s[ym], [k]: e.target.value === "" ? undefined : Number(e.target.value.replace(/[^\d.]/g, "")) } }));
  };
  const fields: [keyof MonthlyTargets, string][] = [
    ["earnings", "Earnings (₹ received)"],
    ["leads", "Leads"],
    ["appointments", "Appointments"],
    ["won", "Closed won"],
    ["first_reply_min", "First reply (min)"],
  ];
  return (
    <div className="flex flex-col gap-3">
      <Select label="Month" value={ym} onChange={(e) => setYm(e.target.value)} options={months} />
      <div className="grid grid-cols-2 gap-3">
        {fields.map(([k, l]) => (
          <Input key={`${ym}-${k}`} label={l} inputMode="numeric" disabled={!canEdit} value={cur[k] ?? ""} onChange={set(k)} />
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
      {canEdit ? (
        <div className="flex items-center justify-end gap-3">
          {saved ? <span className="text-body-sm text-success-fg">Saved</span> : null}
          <Button size="sm" disabled={pending} onClick={() => run(() => updateSettingsAction({ monthly_targets: { [ym]: Object.fromEntries(Object.entries(cur).filter(([, v]) => v !== undefined && !Number.isNaN(v))) } }), () => setSaved(true))}>
            Save targets
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function SignatureForm({ value, followDays, canEdit }: { value: string; followDays: number; canEdit: boolean }) {
  const [sig, setSig] = useState(value);
  const [days, setDays] = useState(String(followDays));
  const [saved, setSaved] = useState(false);
  const { pending, error, run } = useAction();
  return (
    <div className="flex flex-col gap-3">
      <TextArea label="Signature" value={sig} disabled={!canEdit} onChange={(e) => { setSig(e.target.value); setSaved(false); }} maxLength={500} placeholder="Your name · Company · Phone" />
      <Select label="Follow up when there is no reply after" value={days} disabled={!canEdit} onChange={(e) => { setDays(e.target.value); setSaved(false); }} options={[["0", "Don't create a follow-up"], ["1", "1 day"], ["2", "2 days"], ["3", "3 days"], ["7", "7 days"]].map(([v, l]) => ({ value: v, label: l }))} />
      <ErrorText>{error}</ErrorText>
      {canEdit ? (
        <div className="flex items-center justify-end gap-3">
          {saved ? <span className="text-body-sm text-success-fg">Saved</span> : null}
          <Button size="sm" disabled={pending} onClick={() => run(() => updateSettingsAction({ signature: sig, auto_follow_up_days: Number(days) }), () => setSaved(true))}>
            Save
          </Button>
        </div>
      ) : null}
    </div>
  );
}

type Tpl = { id: string; name: string; subject: string; body: string; used_for: string };
const USED_FOR = [
  ["payment", "Payments"],
  ["follow_up", "Follow-ups"],
  ["appointment", "Appointments"],
  ["new_lead", "New leads"],
  ["other", "Other"],
] as const;

export function TemplateButton({ template, label }: { template?: Tpl; label?: string }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Tpl>(template ?? { id: "", name: "", subject: "", body: "", used_for: "follow_up" });
  const { pending, error, run } = useAction();
  return (
    <>
      {template ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Edit ${template.name}`} className="flex size-8 cursor-pointer items-center justify-center rounded-full text-secondary hover:bg-hover">
          <KpiIcon name="dots-three" size={16} />
        </button>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <KpiIcon name="plus" size={16} />
          {label ?? "New template"}
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={template ? "Edit template" : "New template"}
        subtitle="Type {{first_name}}, {{service}}, {{amount}}, {{due_date}}, {{company}} or {{my_name}} to personalise."
        footer={
          <>
            {template ? (
              <Button variant="danger-ghost" disabled={pending} onClick={() => confirm(`Delete “${template.name}”?`) && run(() => deleteTemplateAction(template.id), () => setOpen(false))}>
                Delete
              </Button>
            ) : null}
            <span className="flex-1" />
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={pending} onClick={() => run(() => saveTemplateAction({ ...f, used_for: f.used_for as "follow_up" }), () => setOpen(false))}>
              {pending ? "Saving…" : "Save template"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <Input label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} />
          <Select label="Used for" value={f.used_for} onChange={(e) => setF({ ...f, used_for: e.target.value })} options={USED_FOR.map(([v, l]) => ({ value: v, label: l }))} />
        </div>
        <Input label="Subject" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} maxLength={200} />
        <TextArea label="Message" rows={8} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={5000} />
        <ErrorText>{error}</ErrorText>
      </Modal>
    </>
  );
}
