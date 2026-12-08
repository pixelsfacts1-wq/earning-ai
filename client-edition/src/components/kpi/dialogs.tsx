"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { FloatingPanel, useFloatingMenu } from "@/components/ui/floating";
import {
  addActivityAction,
  bookAppointmentAction,
  createFollowUpAction,
  createLeadAction,
  createPaymentAction,
  logAppointmentOutcomeAction,
  logEmailAction,
  logFollowUpAction,
  recordPaymentAction,
  snoozeFollowUpAction,
} from "@/app/kpi/actions";
import {
  APPOINTMENT_KINDS,
  APPOINTMENT_LABEL,
  FOLLOW_UP_LABEL,
  FOLLOW_UP_OUTCOMES,
  FOLLOW_UP_TYPES,
  LOST_REASONS,
  OUTCOMES,
  OUTCOME_LABEL,
  PAYMENT_METHODS,
  SOURCES,
  SOURCE_LABEL,
  STAGES,
  STAGE_LABEL,
  durationText,
  firstName,
  fmtDate,
  inr,
  mergeTemplate,
  parseAmount,
  type FollowUpType,
  type Outcome,
} from "@/lib/kpi/model";
import { Choice, ErrorText, Input, Modal, Select, TextArea, Toggle, fromLocalInput, toLocalInput, todayInput, useAction } from "./client-ui";
import { KpiIcon, type KpiIconName } from "./kpi-icon";
import { Avatar } from "./ui";

export type LeadLite = { id: string; name: string; company: string | null; phone: string | null; email: string | null; service: string | null; expected_value: number | null; owner_id: string | null };
export type TeamLite = { id: string; full_name: string; email: string };
export type TemplateLite = { id: string; name: string; subject: string; body: string; used_for: string };

const teamOptions = (team: TeamLite[], none = false) => [...(none ? [{ value: "", label: "Unassigned" }] : []), ...team.map((t) => ({ value: t.id, label: t.full_name || t.email }))];
const TYPE_ICON: Record<FollowUpType, KpiIconName> = { call: "phone", whatsapp: "chat-circle-dots", email: "envelope-simple", payment: "check", meeting: "calendar-blank", other: "dots-three" };

function Footer({ children, left }: { children: ReactNode; left?: ReactNode }) {
  return (
    <>
      {left}
      <span className="flex-1" />
      {children}
    </>
  );
}

function OkNote({ children, icon = "check" }: { children: ReactNode; icon?: KpiIconName }) {
  return (
    <div className="flex items-center gap-2.5 rounded-sm bg-success-subtle p-3 text-body-sm text-success-fg">
      <KpiIcon name={icon} size={18} />
      <p>{children}</p>
    </div>
  );
}

function LeadSelect({ leads, value, onChange }: { leads: LeadLite[]; value: string; onChange: (v: string) => void }) {
  return (
    <Select
      label="Lead"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={[{ value: "", label: "Choose a lead…" }, ...leads.map((l) => ({ value: l.id, label: l.company ? `${l.name} · ${l.company}` : l.name }))]}
    />
  );
}

// ---------------------------------------------------------------------------
// 16 Add lead (drawer)
// ---------------------------------------------------------------------------
export function AddLeadButton({ team, meId, label = "Add lead", variant = "primary" }: { team: TeamLite[]; meId: string; label?: string; variant?: "primary" | "secondary" }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        <KpiIcon name="plus" size={16} />
        {label}
      </Button>
      <AddLeadDrawer
        key={key}
        open={open}
        team={team}
        meId={meId}
        onClose={() => setOpen(false)}
        onSaved={() => {
          setOpen(false);
          setKey((k) => k + 1);
        }}
        onAnother={() => setKey((k) => k + 1)}
      />
    </>
  );
}

function AddLeadDrawer({ open, onClose, onSaved, team, meId, onAnother }: { open: boolean; onClose: () => void; onSaved: () => void; team: TeamLite[]; meId: string; onAnother: () => void }) {
  const { pending, error, run } = useAction();
  const [f, setF] = useState(() => ({ name: "", phone: "", email: "", source: "meta", service: "", expected_value: "", owner_id: meId, follow: toLocalInput(new Date(Date.now() + 60 * 60_000)), follow_type: "call", note: "", tags: [] as string[], tag: "", paid_amount: "", paid_on: todayInput(), next_amount: "", next_due: "" }));
  const [dup, setDup] = useState<{ id: string; name: string; source: string; created_at: string } | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  function save(another: boolean, force = false) {
    run(
      async () => {
        const r = await createLeadAction({
          name: f.name,
          phone: f.phone,
          email: f.email,
          source: f.source as (typeof SOURCES)[number],
          service: f.service,
          expected_value: f.expected_value,
          owner_id: f.owner_id,
          tags: f.tags,
          note: f.note,
          follow_up_at: fromLocalInput(f.follow),
          follow_up_type: f.follow_type as FollowUpType,
          paid_amount: f.paid_amount,
          paid_on: f.paid_amount ? f.paid_on : "",
          next_amount: f.next_amount,
          next_due: f.next_due,
          force,
        });
        if (!r.ok && "duplicate" in r && r.duplicate) {
          setDup(r.duplicate);
          return { ok: false as const, error: "" };
        }
        return r;
      },
      () => {
        if (another) onAnother();
        else onSaved();
      },
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      width={480}
      title="Add lead"
      subtitle="Only a name and one way to reach them are needed."
      footer={
        <Footer left={<Button variant="ghost" disabled={pending} onClick={() => save(true, Boolean(dup))}>Save and add another</Button>}>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={pending} onClick={() => save(false, Boolean(dup))}>
            <KpiIcon name="check" size={16} />
            {pending ? "Saving…" : dup ? "Save anyway" : "Save lead"}
          </Button>
        </Footer>
      }
    >
      <Input label="Full name *" value={f.name} onChange={set("name")} autoFocus required maxLength={120} />
      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <Input label="Phone" icon="phone" value={f.phone} onChange={(e) => { setDup(null); set("phone")(e); }} inputMode="tel" placeholder="+91 …" />
        <Input label="Email" icon="envelope-simple" type="email" value={f.email} onChange={set("email")} placeholder="name@example.com" />
      </div>
      {dup ? (
        <div className="flex flex-wrap items-center gap-2.5 rounded-sm bg-warning-subtle p-3 text-body-sm text-warning-fg">
          <KpiIcon name="info" size={18} />
          <p className="flex-1">
            This phone already belongs to “{dup.name}” from {SOURCE_LABEL[dup.source as (typeof SOURCES)[number]] ?? dup.source} ({fmtDate(dup.created_at)}).
          </p>
          <Link href={`/kpi/leads?lead=${dup.id}`} onClick={onClose} className="inline-flex h-8 items-center rounded-full border border-line-strong bg-surface px-3 text-label-sm text-primary">
            Open lead
          </Link>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <Select label="Source" value={f.source} onChange={set("source")} options={SOURCES.map((s) => ({ value: s, label: SOURCE_LABEL[s] }))} />
        <Input label="Interested in" value={f.service} onChange={set("service")} placeholder="e.g. LinkedIn service" />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-label-sm text-secondary">Tags</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {f.tags.map((t) => (
            <button key={t} type="button" onClick={() => setF((s) => ({ ...s, tags: s.tags.filter((x) => x !== t) }))} className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full bg-neutral-subtle px-2.5 text-label-sm text-neutral-fg" aria-label={`Remove tag ${t}`}>
              {t} <KpiIcon name="x" size={12} />
            </button>
          ))}
          <input
            value={f.tag}
            onChange={set("tag")}
            onKeyDown={(e) => {
              if (e.key === "Enter" && f.tag.trim()) {
                e.preventDefault();
                setF((s) => ({ ...s, tags: [...new Set([...s.tags, s.tag.trim().slice(0, 40)])], tag: "" }));
              }
            }}
            placeholder="+ Add tag, press Enter"
            aria-label="Add tag"
            className="h-7 w-40 rounded-full bg-transparent px-2 text-label-sm outline-none placeholder:text-secondary focus:bg-subtle"
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <Input label="Expected value (₹)" value={f.expected_value} onChange={set("expected_value")} placeholder="e.g. 80000 or 80K" />
        <Select label="Owner" value={f.owner_id} onChange={set("owner_id")} options={teamOptions(team)} />
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-label-sm text-secondary">Payment (optional)</legend>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Input label="Amount paid (₹)" inputMode="decimal" value={f.paid_amount} onChange={set("paid_amount")} placeholder="e.g. 25000 or 25K" />
          <Input label="Paid on" type="date" icon="calendar-blank" value={f.paid_on} max={todayInput()} onChange={set("paid_on")} />
        </div>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Input label="Next payment (₹)" inputMode="decimal" value={f.next_amount} onChange={set("next_amount")} placeholder="e.g. 55000 or 55K" />
          <Input label="Next due date" type="date" icon="calendar-blank" value={f.next_due} min={todayInput()} onChange={set("next_due")} />
        </div>
        <PaymentHint paid={f.paid_amount} paidOn={f.paid_on} next={f.next_amount} due={f.next_due} />
      </fieldset>
      <div className="grid grid-cols-[1fr_140px] gap-3 max-sm:grid-cols-1">
        <Input label="First follow-up" icon="bell" type="datetime-local" value={f.follow} onChange={set("follow")} />
        <Select label="Type" value={f.follow_type} onChange={set("follow_type")} options={FOLLOW_UP_TYPES.map((t) => ({ value: t, label: FOLLOW_UP_LABEL[t] }))} />
      </div>
      <p className="-mt-2 text-caption text-tertiary">You&apos;ll get a pop-up at this time, repeating until you log it.</p>
      <TextArea label="Note" value={f.note} onChange={set("note")} placeholder="What do they want? Budget, timing…" />
      <ErrorText>{error || null}</ErrorText>
    </Modal>
  );
}

/** What saving the Add lead payment section will do (Figma "KPI · 31 Add lead · payment"). */
function PaymentHint({ paid, paidOn, next, due }: { paid: string; paidOn: string; next: string; due: string }) {
  const p = parseAmount(paid);
  const n = parseAmount(next);
  const day = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-GB", { ...opts, timeZone: "Asia/Kolkata" });
  const parts: string[] = [];
  if (p && Number.isFinite(p) && paidOn) parts.push(`Adds ${inr(p)} to ${day(paidOn, { month: "long" })} earnings and marks the lead Won`);
  if (n && Number.isFinite(n) && due) {
    const remind = new Date(Date.parse(`${due}T12:00:00+05:30`) - 3 * 86_400_000).toISOString().slice(0, 10);
    const soon = remind <= todayInput();
    parts.push(`${parts.length ? "adds" : "Adds"} a pending ${inr(n)} due ${day(due, { day: "numeric", month: "short" })}. ${soon ? "It's due within 3 days, so admins are reminded right away" : `Admins get a reminder 3 days before (${day(remind, { day: "numeric", month: "short" })})`}`);
  }
  return <p className="-mt-1 text-caption text-tertiary">{parts.length ? `${parts.join(", and ")}.` : "Fill these if the client has paid or promised to pay. Leave them empty otherwise."}</p>;
}

// ---------------------------------------------------------------------------
// 13 Log follow-up (dialog)
// ---------------------------------------------------------------------------
export type FollowUpLite = { id: string; leadName: string; leadMeta?: string; title: string; dueAt: string; type: string };

export function LogFollowUpDialog({ open, onClose, item, onSaved }: { open: boolean; onClose: () => void; item: FollowUpLite | null; onSaved?: (id: string) => void }) {
  const { pending, error, run } = useAction();
  const [outcome, setOutcome] = useState<(typeof FOLLOW_UP_OUTCOMES)[number]>("Talked, next step set");
  const [comment, setComment] = useState("");
  const [next, setNext] = useState(() => toLocalInput(new Date(Date.now() + 2 * 86_400_000)));
  const [nextType, setNextType] = useState<FollowUpType>("call");
  const [value, setValue] = useState("");
  const [stage, setStage] = useState("");
  const [openedAt] = useState(() => Date.now());
  if (!item) return null;
  const late = openedAt - Date.parse(item.dueAt);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Log follow-up"
      leading={<Avatar name={item.leadName} size={40} />}
      subtitle={`${item.leadName}${item.leadMeta ? ` · ${item.leadMeta}` : ""} · due ${fmtDate(item.dueAt)}${late > 0 ? `, ${durationText(late)} ago` : ""}`}
      footer={
        <Footer left={<SnoozeButton id={item.id} onDone={onClose} />}>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              run(() => logFollowUpAction({ id: item.id, outcome, comment, next_at: fromLocalInput(next), next_type: nextType, expected_value: value, stage: stage as "" }), () => {
                onSaved?.(item.id);
                onClose();
              })
            }
          >
            <KpiIcon name="check" size={16} />
            {pending ? "Saving…" : "Save & stop reminder"}
          </Button>
        </Footer>
      }
    >
      <Choice label="How did it go?" value={outcome} onChange={setOutcome} options={FOLLOW_UP_OUTCOMES.map((o) => ({ value: o, label: o }))} />
      <TextArea label="Comment (required)" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What did they say? What happens next?" autoFocus />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-caption text-tertiary">Quick add:</span>
        {["Called", "WhatsApp sent", "Email sent", "Meeting set"].map((q) => (
          <button key={q} type="button" onClick={() => setComment((c) => (c ? `${c} ${q}.` : `${q}.`))} className="inline-flex h-6 cursor-pointer items-center rounded-full bg-neutral-subtle px-2.5 text-label-sm text-neutral-fg hover:bg-hover">
            {q}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <Input label="Next follow-up" icon="calendar-blank" type="datetime-local" value={next} onChange={(e) => setNext(e.target.value)} />
        <Select label="Type" value={nextType} onChange={(e) => setNextType(e.target.value as FollowUpType)} options={FOLLOW_UP_TYPES.map((t) => ({ value: t, label: FOLLOW_UP_LABEL[t] }))} />
      </div>
      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <Input label="Expected value (₹)" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Optional, e.g. 80K" />
        <Select label="Stage" value={stage} onChange={(e) => setStage(e.target.value)} options={[{ value: "", label: "Keep as is" }, ...STAGES.filter((s) => s !== "lost").map((s) => ({ value: s, label: STAGE_LABEL[s] }))]} />
      </div>
      <OkNote>
        Saving turns off this reminder{next ? ` and sets a new one for ${new Date(next).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}.
      </OkNote>
      <ErrorText>{error}</ErrorText>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 24 Snooze menu
// ---------------------------------------------------------------------------
export function SnoozeButton({ id, onDone, size = "md", variant = "ghost" }: { id: string; onDone?: () => void; size?: "md" | "sm"; variant?: "ghost" | "secondary" }) {
  const { open, setOpen, anchorRef, panelRef } = useFloatingMenu<HTMLDivElement>();
  const { pending, error, run } = useAction();
  const [base, setBase] = useState(() => Date.now());
  const at = (h: number, m = 0, addDays = 0) => {
    const d = new Date(base);
    d.setDate(d.getDate() + addDays);
    d.setHours(h, m, 0, 0);
    return d;
  };
  const tonight = at(20);
  const tomorrow = at(10, 0, 1);
  const opts: { label: string; minutes?: number; until?: Date }[] = [
    { label: "15 min", minutes: 15 },
    { label: "30 min", minutes: 30 },
    { label: "1 hour", minutes: 60 },
    ...(tonight.getTime() > base + 30 * 60_000 ? [{ label: "Tonight", until: tonight }] : []),
    { label: "Tomorrow morning", until: tomorrow },
  ];
  const [custom, setCustom] = useState("");
  return (
    <div ref={anchorRef} className="w-fit">
      <Button variant={variant} size={size} aria-expanded={open} onClick={() => { setBase(Date.now()); setOpen((o) => !o); }}>
        <KpiIcon name="clock" size={16} />
        Snooze
      </Button>
      {open ? (
        <FloatingPanel anchorRef={anchorRef} panelRef={panelRef} placement="top-start" role="menu" aria-label="Snooze this reminder" className="flex w-64 flex-col gap-0.5 rounded-md p-2">
          <p className="px-2.5 py-1.5 text-caption text-tertiary">Snooze this reminder</p>
          {opts.map((o) => (
            <button
              key={o.label}
              role="menuitem"
              type="button"
              disabled={pending}
              onClick={() =>
                run(() => snoozeFollowUpAction({ id, minutes: o.minutes, until: o.until?.toISOString() }), () => {
                  window.dispatchEvent(new CustomEvent("kpi:follow-up-closed", { detail: id }));
                  setOpen(false);
                  onDone?.();
                })
              }
              className="flex h-9 cursor-pointer items-center justify-between rounded-sm px-2.5 text-label hover:bg-subtle"
            >
              {o.label}
              <span className="text-caption text-tertiary">
                {(o.until ?? new Date(base + (o.minutes ?? 0) * 60_000)).toLocaleString("en-US", { ...(o.until && o.until.getDate() !== new Date(base).getDate() ? { weekday: "short" } : {}), hour: "numeric", minute: "2-digit" })}
              </span>
            </button>
          ))}
          <div className="flex items-center gap-1.5 px-1.5 pt-1">
            <input type="datetime-local" aria-label="Pick date and time" value={custom} onChange={(e) => setCustom(e.target.value)} className="h-8 min-w-0 flex-1 rounded-xs border border-line px-2 text-caption" />
            <Button size="sm" variant="secondary" disabled={!custom || pending} onClick={() => run(() => snoozeFollowUpAction({ id, until: fromLocalInput(custom) }), () => { setOpen(false); onDone?.(); })}>
              Set
            </Button>
          </div>
          <hr className="my-1 border-0 border-t border-line" />
          <p className="px-2.5 pb-1 text-caption text-tertiary">Only this lead is snoozed.</p>
          <ErrorText>{error}</ErrorText>
        </FloatingPanel>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 23 Add follow-up (dialog)
// ---------------------------------------------------------------------------
export function AddFollowUpButton({ leads, team, meId, leadId, label = "Add follow-up", variant = "primary", size = "md", trigger }: { leads: LeadLite[]; team: TeamLite[]; meId: string; leadId?: string; label?: string; variant?: "primary" | "secondary" | "ghost"; size?: "md" | "sm"; trigger?: (open: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useAction();
  const [lead, setLead] = useState(leadId ?? "");
  const [type, setType] = useState<FollowUpType>("call");
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() + 60 * 60_000)));
  const [title, setTitle] = useState("");
  const [owner, setOwner] = useState(leads.find((l) => l.id === leadId)?.owner_id ?? meId);
  const quick: [string, () => Date][] = [
    ["In 1 hour", () => new Date(Date.now() + 3_600_000)],
    ["Tonight 8 PM", () => { const d = new Date(); d.setHours(20, 0, 0, 0); return d; }],
    ["Tomorrow 10 AM", () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d; }],
    ["Monday", () => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); d.setHours(10, 0, 0, 0); return d; }],
  ];
  return (
    <>
      {trigger ? (
        trigger(() => setOpen(true))
      ) : (
        <Button variant={variant} size={size} onClick={() => setOpen(true)}>
          <KpiIcon name={variant === "primary" ? "plus" : "bell"} size={16} />
          {label}
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        width={520}
        title="Add follow-up"
        subtitle="Set a time and we’ll remind the owner until it’s done."
        footer={
          <Footer>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={pending || !lead} onClick={() => run(() => createFollowUpAction({ leadId: lead, type, title: title || `${FOLLOW_UP_LABEL[type]} ${leads.find((l) => l.id === lead)?.name ?? ""}`.trim(), due_at: fromLocalInput(when), owner_id: owner }), () => setOpen(false))}>
              <KpiIcon name="bell" size={16} />
              {pending ? "Saving…" : "Add follow-up"}
            </Button>
          </Footer>
        }
      >
        {leadId ? null : <LeadSelect leads={leads} value={lead} onChange={setLead} />}
        <Choice label="Type" value={type} onChange={setType} options={FOLLOW_UP_TYPES.filter((t) => t !== "other").map((t) => ({ value: t, label: FOLLOW_UP_LABEL[t], icon: TYPE_ICON[t] }))} />
        <Input label="Date & time" icon="calendar-blank" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        <div className="-mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-caption text-tertiary">Quick:</span>
          {quick.map(([l, f]) => (
            <button key={l} type="button" onClick={() => setWhen(toLocalInput(f()))} className="inline-flex h-6 cursor-pointer items-center rounded-full bg-neutral-subtle px-2.5 text-label-sm text-neutral-fg hover:bg-hover">
              {l}
            </button>
          ))}
        </div>
        <TextArea label="What to do" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Collect ₹20,000 for LinkedIn service" maxLength={300} />
        <Select label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)} options={teamOptions(team)} />
        <ErrorText>{error}</ErrorText>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------------------
// 22 Record payment / promise a payment
// ---------------------------------------------------------------------------
export type PaymentLite = { id: string; leadId: string; leadName: string; service: string | null; amount: number; due_date: string | null };

export function RecordPaymentButton({ payment, leads, label = "Record payment", variant = "primary", size = "md" }: { payment?: PaymentLite; leads: LeadLite[]; label?: string; variant?: "primary" | "secondary"; size?: "md" | "sm" }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useAction();
  const [lead, setLead] = useState(payment?.leadId ?? "");
  const [amount, setAmount] = useState(payment ? String(payment.amount) : "");
  const [date, setDate] = useState(todayInput());
  const [method, setMethod] = useState<(typeof PAYMENT_METHODS)[number]>("UPI");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const [full, setFull] = useState(true);
  const [restDue, setRestDue] = useState("");
  const leadName = payment?.leadName ?? leads.find((l) => l.id === lead)?.name;
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        {payment ? null : <KpiIcon name="plus" size={16} />}
        {label}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        width={520}
        title="Record payment"
        leading={leadName ? <Avatar name={leadName} size={40} /> : undefined}
        subtitle={leadName ? `${leadName}${payment?.service ? ` · ${payment.service}` : ""}` : "Money that has reached you."}
        footer={
          <Footer>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={pending || !lead}
              onClick={() => run(() => recordPaymentAction({ paymentId: payment?.id ?? "", leadId: lead, amount, received_at: date, method, reference: ref, note, full, rest_due: restDue }), () => setOpen(false))}
            >
              <KpiIcon name="check" size={16} />
              {pending ? "Saving…" : "Save payment"}
            </Button>
          </Footer>
        }
      >
        {payment ? null : <LeadSelect leads={leads} value={lead} onChange={setLead} />}
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Input label="Amount received (₹)" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Input label="Received on" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Select label="Method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)} options={PAYMENT_METHODS.map((m) => ({ value: m, label: m }))} />
          <Input label="Reference" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="UPI ref (optional)" />
        </div>
        {payment ? <p className="text-body-sm text-secondary">Against: promised {inr(payment.amount)}{payment.due_date ? ` · due ${fmtDate(payment.due_date)}` : ""}</p> : null}
        <Choice
          label="Is this the full amount?"
          tone="success"
          value={full ? "full" : "part"}
          onChange={(v) => setFull(v === "full")}
          options={[
            { value: "full", label: "Full payment" },
            { value: "part", label: "Part payment, rest due later" },
          ]}
        />
        {!full && payment ? <Input label="Rest due on" type="date" value={restDue} onChange={(e) => setRestDue(e.target.value)} /> : null}
        <TextArea label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
        <OkNote>Adds {amount ? inr(Number(amount)) : "this amount"} to this month’s earnings, marks the lead Won{full ? " and stops the payment reminder" : ""}.</OkNote>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </>
  );
}

export function PromisePaymentButton({ leads, team, meId, leadId, size = "md", variant = "secondary" }: { leads: LeadLite[]; team: TeamLite[]; meId: string; leadId?: string; size?: "md" | "sm"; variant?: "primary" | "secondary" }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useAction();
  const l0 = leads.find((l) => l.id === leadId);
  const [lead, setLead] = useState(leadId ?? "");
  const [amount, setAmount] = useState(l0?.expected_value ? String(l0.expected_value) : "");
  const [due, setDue] = useState("");
  const [service, setService] = useState(l0?.service ?? "");
  const [owner, setOwner] = useState(l0?.owner_id ?? meId);
  const [remind, setRemind] = useState(true);
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        <KpiIcon name="calendar-blank" size={16} />
        Add pending payment
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        width={520}
        title="Add pending payment"
        subtitle="A payment the client has promised. It shows in Earnings as pending until received."
        footer={
          <Footer>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={pending || !lead} onClick={() => run(() => createPaymentAction({ leadId: lead, amount, due_date: due, service, owner_id: owner, remind }), () => setOpen(false))}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </Footer>
        }
      >
        {leadId ? null : <LeadSelect leads={leads} value={lead} onChange={setLead} />}
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Input label="Amount (₹)" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Input label="Due on" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Input label="Service" value={service} onChange={(e) => setService(e.target.value)} placeholder="e.g. LinkedIn service" />
          <Select label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)} options={teamOptions(team)} />
        </div>
        <label className="flex items-center justify-between gap-3 text-label">
          Remind the owner on the due day
          <Toggle checked={remind} onChange={setRemind} label="Remind the owner on the due day" />
        </label>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------------------
// 17 Email composer (drawer). Opens the user's own mail app (mailto) and logs the email.
// ---------------------------------------------------------------------------
export function EmailButton({ lead, templates, myName, signature, followUpDays, label = "Email", variant = "secondary", size = "md", iconOnly }: { lead: LeadLite; templates: TemplateLite[]; myName: string; signature?: string | null; followUpDays: number; label?: string; variant?: "secondary" | "ghost"; size?: "md" | "sm"; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useAction();
  const [tpl, setTpl] = useState(templates[0]?.id ?? "");
  const t = templates.find((x) => x.id === tpl);
  const vars = useMemo(
    () => ({ first_name: firstName(lead.name), company: lead.company ?? "", service: lead.service ?? "", amount: lead.expected_value ? inr(lead.expected_value) : "", due_date: "", my_name: myName, owner_name: myName }),
    [lead, myName],
  );
  const [subject, setSubject] = useState(t?.subject ?? "");
  const [body, setBody] = useState(t ? t.body + (signature ? `\n\n${signature}` : "") : "");
  const [follow, setFollow] = useState(followUpDays > 0);
  const preview = mergeTemplate(subject, vars);
  const hasEmail = Boolean(lead.email);
  function send() {
    const s = mergeTemplate(subject, vars);
    const b = mergeTemplate(body, vars);
    run(
      () => logEmailAction({ leadId: lead.id, to: lead.email ?? "", subject: s, body: b, template: t?.name, followUpDays: follow ? followUpDays || 2 : 0 }),
      () => {
        window.location.href = `mailto:${encodeURIComponent(lead.email ?? "")}?subject=${encodeURIComponent(s)}&body=${encodeURIComponent(b)}`;
        setOpen(false);
      },
    );
  }
  return (
    <>
      {iconOnly ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Email ${lead.name}`} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-surface text-secondary hover:bg-subtle hover:text-primary">
          <KpiIcon name="envelope-simple" size={16} />
        </button>
      ) : (
        <Button variant={variant} size={size} onClick={() => setOpen(true)}>
          <KpiIcon name="envelope-simple" size={16} />
          {label}
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        variant="drawer"
        width={600}
        title="Send email"
        subtitle={[lead.name, lead.company, lead.service].filter(Boolean).join(" · ")}
        footer={
          <Footer>
            <Button disabled={pending || !hasEmail} onClick={send}>
              <KpiIcon name="paper-plane-tilt" size={16} />
              {pending ? "Opening…" : "Send email"}
            </Button>
          </Footer>
        }
      >
        <div className="flex items-center gap-2 rounded-sm border border-line px-3 py-2">
          <span className="text-label-sm text-tertiary">To</span>
          {hasEmail ? <span className="inline-flex h-6 items-center rounded-full bg-sky-subtle px-2.5 text-label-sm text-sky-fg">{lead.name} · {lead.email}</span> : <span className="text-body-sm text-danger-fg">This lead has no email address yet.</span>}
        </div>
        <Select
          label="Template"
          value={tpl}
          onChange={(e) => {
            const n = templates.find((x) => x.id === e.target.value);
            setTpl(e.target.value);
            if (n) {
              setSubject(n.subject);
              setBody(n.body + (signature ? `\n\n${signature}` : ""));
            }
          }}
          options={[{ value: "", label: "No template" }, ...templates.map((x) => ({ value: x.id, label: x.name }))]}
        />
        <Input label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <TextArea label="Message" value={body} onChange={(e) => setBody(e.target.value)} rows={9} />
        <div className="-mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-caption text-tertiary">Insert:</span>
          {[["First name", "first_name"], ["Service", "service"], ["Amount", "amount"], ["Company", "company"], ["My name", "my_name"]].map(([l, k]) => (
            <button key={k} type="button" onClick={() => setBody((b) => `${b}{{${k}}}`)} className="inline-flex h-6 cursor-pointer items-center rounded-full bg-neutral-subtle px-2.5 text-label-sm text-neutral-fg hover:bg-hover">
              {l}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-1 rounded-sm bg-subtle p-3">
          <p className="font-mono text-mono-sm uppercase text-tertiary">Preview for {firstName(lead.name)}</p>
          <p className="text-body-sm text-primary">{preview}</p>
          <p className="line-clamp-3 whitespace-pre-line text-body-sm text-secondary">{mergeTemplate(body, vars)}</p>
        </div>
        <label className="flex items-center gap-2 text-body-sm">
          <Toggle checked={follow} onChange={setFollow} label="Create follow-up if no reply" />
          Create a follow-up if no reply in {followUpDays || 2} days
        </label>
        <p className="text-caption text-tertiary">Opens in your email app with everything filled in, and logs the email on this lead.</p>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------------------
// 05 Book appointment · 06 Log appointment outcome
// ---------------------------------------------------------------------------
export function BookAppointmentButton({ leads, team, meId, leadId, label = "Book appointment", variant = "secondary", size = "md" }: { leads: LeadLite[]; team: TeamLite[]; meId: string; leadId?: string; label?: string; variant?: "primary" | "secondary"; size?: "md" | "sm" }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useAction();
  const [lead, setLead] = useState(leadId ?? "");
  const [kind, setKind] = useState<(typeof APPOINTMENT_KINDS)[number]>("meeting");
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() + 86_400_000)));
  const [duration, setDuration] = useState("60");
  const [location, setLocation] = useState("");
  const [host, setHost] = useState(meId);
  const [remind, setRemind] = useState(true);
  const icons: Record<string, KpiIconName> = { video_call: "eye", phone_call: "phone", meeting: "users-three" };
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        <KpiIcon name="calendar-blank" size={16} />
        {label}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Book appointment"
        subtitle="Schedule a meeting, video call or phone call."
        footer={
          <Footer>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={pending || !lead} onClick={() => run(() => bookAppointmentAction({ leadId: lead, kind, starts_at: fromLocalInput(when), duration_min: duration, location, host_id: host, remind_lead: remind }), () => setOpen(false))}>
              <KpiIcon name="check" size={16} />
              {pending ? "Booking…" : "Book appointment"}
            </Button>
          </Footer>
        }
      >
        {leadId ? null : <LeadSelect leads={leads} value={lead} onChange={setLead} />}
        <Choice label="Appointment type" value={kind} onChange={setKind} options={APPOINTMENT_KINDS.map((k) => ({ value: k, label: APPOINTMENT_LABEL[k], icon: icons[k] }))} />
        <div className="grid grid-cols-[1fr_140px] gap-3 max-sm:grid-cols-1">
          <Input label="Date & time" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          <Select label="Duration" value={duration} onChange={(e) => setDuration(e.target.value)} options={["30", "60", "90", "120"].map((d) => ({ value: d, label: `${d} min` }))} />
        </div>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Input label="Location or link" value={location} onChange={(e) => setLocation(e.target.value)} />
          <Select label="Hosted by" value={host} onChange={(e) => setHost(e.target.value)} options={teamOptions(team)} />
        </div>
        <label className="flex items-center justify-between gap-3 text-label">
          Remind the lead 1 day and 2 hours before
          <Toggle checked={remind} onChange={setRemind} label="Remind the lead" />
        </label>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </>
  );
}

export function LogOutcomeButton({ appointmentId, leadName, kind, label = "Log outcome", variant = "primary", size = "md" }: { appointmentId: string; leadName: string; kind: string; label?: string; variant?: "primary" | "secondary"; size?: "md" | "sm" }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useAction();
  const [outcome, setOutcome] = useState<Outcome | "">("");
  const [note, setNote] = useState("");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [nextDate, setNextDate] = useState("");
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        <KpiIcon name="check" size={16} />
        {label}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="How did the appointment go?"
        subtitle={`${leadName} · ${APPOINTMENT_LABEL[kind as keyof typeof APPOINTMENT_LABEL] ?? kind}`}
        footer={
          <Footer>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={pending || !outcome}
              onClick={() =>
                run(() => logAppointmentOutcomeAction({ id: appointmentId, outcome: outcome as Outcome, note, expected_value: value, lost_reason: reason, next_step: nextStep, next_step_date: nextDate }), () => setOpen(false))
              }
            >
              {pending ? "Saving…" : "Save outcome"}
            </Button>
          </Footer>
        }
      >
        <Choice label="Outcome" value={outcome} onChange={setOutcome} options={OUTCOMES.map((o) => ({ value: o, label: OUTCOME_LABEL[o] }))} />
        <TextArea label="Scenario" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did they ask for? What is the main worry?" />
        {outcome === "won" || outcome === "follow_up" ? <Input label={outcome === "won" ? "Order value (₹) *" : "Expected order value (₹)"} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} /> : null}
        {outcome === "lost" ? <Select label="Why was it lost?" value={reason} onChange={(e) => setReason(e.target.value)} options={[{ value: "", label: "Pick a reason" }, ...LOST_REASONS.map((r) => ({ value: r, label: r }))]} /> : null}
        {outcome === "follow_up" ? (
          <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
            <Input label="Next step" value={nextStep} onChange={(e) => setNextStep(e.target.value)} placeholder="Send quote + sample dispatch" />
            <Input label="Next step by" type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
          </div>
        ) : null}
        <ErrorText>{error}</ErrorText>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------------------
// Note / comment composer (lead detail + quick view)
// ---------------------------------------------------------------------------
export function Composer({ leadId, team, meId, overdue, compact, email, afterSave }: { leadId: string; team: TeamLite[]; meId: string; overdue?: boolean; compact?: boolean; email?: ReactNode; afterSave?: ReactNode }) {
  const [mode, setMode] = useState<"note" | "comment">("note");
  const [saved, setSaved] = useState(false);
  const [kind, setKind] = useState<"note" | "call" | "whatsapp" | "email" | "meeting" | "quote">("note");
  const [text, setText] = useState("");
  const { pending, error, run } = useAction();
  const mates = team.filter((t) => t.id !== meId);
  const query = mode === "comment" ? /@([\w.]*)$/.exec(text)?.[1] : undefined;
  const suggestions = query !== undefined ? mates.filter((m) => (m.full_name || m.email).toLowerCase().includes(query.toLowerCase())).slice(0, 5) : [];
  const mentions = mates.filter((m) => text.includes(`@${(m.full_name || m.email).split(" ")[0]}`)).map((m) => m.id);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  return (
    <div className={cn("flex flex-col gap-3 rounded-md bg-subtle p-3", compact && "bg-transparent p-0")}>
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Write a" className="flex gap-0.5 rounded-full bg-surface p-[3px]">
          {(
            [
              ["note", "Note", "plus"],
              ["comment", compact ? "Comment @" : "Internal comment", "at"],
            ] as const
          ).map(([k, l, ic]) => (
            <button key={k} role="tab" aria-selected={mode === k} type="button" onClick={() => setMode(k)} className={cn("inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-label-sm", mode === k ? "bg-accent-subtle text-accent-fg" : "text-secondary hover:text-primary")}>
              <KpiIcon name={ic} size={14} />
              {l}
            </button>
          ))}
          {email}
        </div>
      </div>
      <div ref={boxRef}>
        <label className="sr-only" htmlFor={`composer-${leadId}`}>
          {mode === "comment" ? "Internal comment" : "Note"}
        </label>
        <textarea
          id={`composer-${leadId}`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSaved(false);
          }}
          rows={3}
          maxLength={4000}
          placeholder={mode === "comment" ? "Type @ to tag a teammate. Only your team sees this." : "What happened? What did they ask for? What is the next step?"}
          className="min-h-[88px] w-full resize-y rounded-sm border border-line-strong bg-surface px-3 py-2.5 text-body outline-none placeholder:text-tertiary focus:border-accent focus:shadow-focus-accent"
        />
        {suggestions.length ? (
          <FloatingPanel anchorRef={boxRef} panelRef={listRef} placement="bottom-start" aria-label="Tag a teammate" className="w-56 rounded-sm p-1">
          <ul>
            {suggestions.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => setText((t) => t.replace(/@[\w.]*$/, `@${(m.full_name || m.email).split(" ")[0]} `))} className="flex w-full cursor-pointer items-center gap-2 rounded-xs px-2 py-1.5 text-label-sm hover:bg-subtle">
                  <Avatar name={m.full_name || m.email} size={24} />
                  {m.full_name || m.email}
                </button>
              </li>
            ))}
          </ul>
          </FloatingPanel>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {mode === "note" && !compact
          ? (["call", "whatsapp", "email", "meeting", "quote"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind((c) => (c === k ? "note" : k))} className={cn("inline-flex h-7 cursor-pointer items-center rounded-full border px-3 text-label-sm", kind === k ? "border-ink bg-ink text-on-ink" : "border-line bg-surface text-primary hover:bg-subtle")}>
                {k === "quote" ? "Quote sent" : k === "whatsapp" ? "WhatsApp" : k[0].toUpperCase() + k.slice(1)}
              </button>
            ))
          : null}
        <p className="min-w-0 flex-1 text-caption text-tertiary">{mode === "comment" ? "Tagged teammates get a notification." : overdue ? "Saving a note on an overdue lead logs the follow-up." : ""}</p>
        <Button
          size="sm"
          disabled={pending || !text.trim()}
          onClick={() =>
            run(() => addActivityAction({ leadId, kind: mode === "comment" ? "comment" : kind, body: text, mentions, closeOverdue: Boolean(overdue) && mode === "note" }), () => {
              setText("");
              setKind("note");
              setSaved(true);
            })
          }
        >
          {pending ? "Saving…" : mode === "comment" ? "Post comment" : "Save note"}
        </Button>
      </div>
      {saved && afterSave ? afterSave : null}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
