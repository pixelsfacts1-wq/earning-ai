"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { FloatingPanel, useFloatingMenu } from "@/components/ui/floating";
import { bulkLeadsAction, importLeadsAction, updateLeadAction, updateSettingsAction, type SettingsInput } from "@/app/kpi/actions";
import { LOST_REASONS, STAGES, STAGE_LABEL, type Stage } from "@/lib/kpi/model";
import { ErrorText, Modal, Select, Toggle, fromLocalInput, toLocalInput, useAction } from "./client-ui";
import { AddFollowUpButton, LogFollowUpDialog, SnoozeButton, type FollowUpLite, type LeadLite, type TeamLite } from "./dialogs";
import { KpiIcon, type KpiIconName } from "./kpi-icon";

/** Follow-up row actions (Figma 11): call, email, snooze, log. */
export function FollowUpActions({ item, phone, email, done }: { item: FollowUpLite; phone: string | null; email: string | null; done?: boolean }) {
  const [open, setOpen] = useState(false);
  if (done) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {phone ? (
        <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} aria-label={`Call ${item.leadName}`} className="inline-flex size-8 items-center justify-center rounded-full border border-line-strong bg-surface text-secondary hover:bg-subtle hover:text-primary">
          <KpiIcon name="phone" size={16} />
        </a>
      ) : null}
      {email ? (
        <a href={`mailto:${email}`} aria-label={`Email ${item.leadName}`} className="inline-flex size-8 items-center justify-center rounded-full border border-line-strong bg-surface text-secondary hover:bg-subtle hover:text-primary">
          <KpiIcon name="envelope-simple" size={16} />
        </a>
      ) : null}
      <SnoozeButton id={item.id} size="sm" variant="secondary" />
      <Button size="sm" onClick={() => setOpen(true)}>
        <KpiIcon name="check" size={16} />
        Log follow-up
      </Button>
      <LogFollowUpDialog key={open ? "o" : "c"} open={open} item={item} onClose={() => setOpen(false)} onSaved={(id) => window.dispatchEvent(new CustomEvent("kpi:follow-up-closed", { detail: id }))} />
    </div>
  );
}

/** Generic "log this follow-up" button (banner / quick view). */
export function LogButton({ item, label = "Log follow-up", size = "sm" }: { item: FollowUpLite; label?: string; size?: "sm" | "md" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} onClick={() => setOpen(true)}>
        <KpiIcon name="check" size={16} />
        {label}
      </Button>
      <LogFollowUpDialog key={open ? "o" : "c"} open={open} item={item} onClose={() => setOpen(false)} onSaved={(id) => window.dispatchEvent(new CustomEvent("kpi:follow-up-closed", { detail: id }))} />
    </>
  );
}

/**
 * Lead quick view "Next follow-up". With no open follow-up it opens Add follow-up for this lead;
 * with one, it opens Log follow-up (log it, set the next one, or snooze).
 */
export function NextFollowUpField({ lead, team, meId, next, label }: { lead: LeadLite; team: TeamLite[]; meId: string; next: FollowUpLite | null; label: string }) {
  const [open, setOpen] = useState(false);
  const box = "flex h-11 w-full cursor-pointer items-center gap-2 rounded-sm border border-line-strong bg-surface px-3 text-left text-body outline-none transition-colors hover:bg-subtle focus-visible:shadow-focus-ring";
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <span className="text-label-sm text-secondary">Next follow-up</span>
      {next ? (
        <>
          <button type="button" className={box} onClick={() => setOpen(true)} aria-label={`Next follow-up ${label}. Log or snooze it`}>
            <KpiIcon name="bell" size={16} className="text-secondary" />
            <span className="min-w-0 flex-1 truncate">{label}</span>
            <span className="text-label-sm text-accent-fg">Log</span>
          </button>
          <LogFollowUpDialog key={open ? "o" : "c"} open={open} item={next} onClose={() => setOpen(false)} onSaved={(id) => window.dispatchEvent(new CustomEvent("kpi:follow-up-closed", { detail: id }))} />
        </>
      ) : (
        <AddFollowUpButton
          leads={[lead]}
          team={team}
          meId={meId}
          leadId={lead.id}
          trigger={(openIt) => (
            <button type="button" className={box} onClick={openIt} aria-label="Next follow-up not set. Set one">
              <KpiIcon name="bell" size={16} className="text-secondary" />
              <span className="min-w-0 flex-1 truncate text-tertiary">Not set</span>
              <span className="text-label-sm text-accent-fg">Set</span>
            </button>
          )}
        />
      )}
    </div>
  );
}

/** Shown under the note box after saving a note on a lead with no next follow-up. */
export function SetFollowUpHint({ lead, team, meId }: { lead: LeadLite; team: TeamLite[]; meId: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-sm bg-warning-subtle px-3 py-2 text-body-sm text-warning-fg">
      <KpiIcon name="bell" size={16} />
      <span className="flex-1">No next follow-up for this lead.</span>
      <AddFollowUpButton
        leads={[lead]}
        team={team}
        meId={meId}
        leadId={lead.id}
        trigger={(openIt) => (
          <button type="button" onClick={openIt} className="cursor-pointer text-label-sm text-primary underline underline-offset-2">
            Set one?
          </button>
        )}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Settings toggles (admins edit; members see them read-only)
// ---------------------------------------------------------------------------
export function SettingToggle({ field, label, hint, value, canEdit }: { field: keyof SettingsInput; label: string; hint?: string; value: boolean; canEdit: boolean }) {
  const [on, setOn] = useState(value);
  const { error, run } = useAction();
  return (
    <div className="flex items-center gap-3 border-t border-line py-3 first:border-0">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-label">{label}</p>
        {hint ? <p className="text-caption text-tertiary">{hint}</p> : null}
        <ErrorText>{error}</ErrorText>
      </div>
      <Toggle
        checked={on}
        label={label}
        disabled={!canEdit}
        onChange={(v) => {
          setOn(v);
          run(() => updateSettingsAction({ [field]: v } as SettingsInput), undefined);
        }}
      />
    </div>
  );
}

export function SettingSegment<T extends string | number>({ field, label, options, labels, value, canEdit }: { field: keyof SettingsInput; label: string; options: readonly T[]; labels: readonly string[]; value: T; canEdit: boolean }) {
  const [cur, setCur] = useState<T>(value);
  const { error, run } = useAction();
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-label-sm text-secondary">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex gap-0.5 rounded-sm bg-subtle p-[3px]">
        {options.map((o) => (
          <button
            key={String(o)}
            type="button"
            role="radio"
            aria-checked={cur === o}
            disabled={!canEdit}
            onClick={() => {
              setCur(o);
              run(() => updateSettingsAction({ [field]: o } as SettingsInput));
            }}
            className={cn("h-8 flex-1 cursor-pointer rounded-xs text-label-sm disabled:cursor-not-allowed", cur === o ? "bg-surface text-primary shadow-soft" : "text-secondary")}
          >
            {labels[options.indexOf(o)] ?? String(o)}
          </button>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function QuietHours({ start, end, canEdit }: { start: string; end: string; canEdit: boolean }) {
  const [s, setS] = useState(start);
  const [e, setE] = useState(end);
  const { error, run, pending } = useAction();
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-label-sm text-secondary">Quiet hours (pop-ups only, no sound or WhatsApp)</p>
      <div className="flex items-center gap-2">
        <input type="time" aria-label="Quiet hours start" value={s} disabled={!canEdit} onChange={(x) => setS(x.target.value)} className="h-10 rounded-sm border border-line-strong px-3" />
        <span className="text-secondary">to</span>
        <input type="time" aria-label="Quiet hours end" value={e} disabled={!canEdit} onChange={(x) => setE(x.target.value)} className="h-10 rounded-sm border border-line-strong px-3" />
        {canEdit && (s !== start || e !== end) ? (
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => updateSettingsAction({ quiet_start: s, quiet_end: e }))}>
            Save
          </Button>
        ) : null}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function BrowserNotifyButton() {
  const [state, setState] = useState(() => (typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"));
  if (state === "unsupported" || state === "granted") return state === "granted" ? <p className="text-caption text-success-fg">Browser notifications are on for this browser.</p> : null;
  return (
    <Button size="sm" variant="secondary" onClick={async () => setState(await Notification.requestPermission())}>
      <KpiIcon name="bell" size={16} />
      Allow browser notifications
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Inline lead editing (quick view / lead detail)
// ---------------------------------------------------------------------------
export function LeadSelectField({ leadId, field, value, team, label }: { leadId: string; field: "owner_id" | "stage"; value: string; team?: TeamLite[]; label: string }) {
  const [cur, setCur] = useState(value);
  const [lost, setLost] = useState(false);
  const [reason, setReason] = useState("");
  const { error, run, pending } = useAction();
  const options =
    field === "owner_id"
      ? [{ value: "", label: "Unassigned" }, ...(team ?? []).map((t) => ({ value: t.id, label: t.full_name || t.email }))]
      : STAGES.map((s) => ({ value: s, label: STAGE_LABEL[s] }));
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <Select
        label={label}
        value={cur}
        disabled={pending}
        onChange={(e) => {
          const v = e.target.value;
          if (field === "stage" && v === "lost") {
            setLost(true);
            return;
          }
          setCur(v);
          run(() => updateLeadAction({ id: leadId, [field]: field === "owner_id" ? v || null : (v as Stage) }));
        }}
        options={options}
      />
      <ErrorText>{error}</ErrorText>
      <Modal
        open={lost}
        onClose={() => setLost(false)}
        width={440}
        title="Why was this deal lost?"
        subtitle="Reports use this to show why deals are lost."
        footer={
          <>
            <span className="flex-1" />
            <Button variant="secondary" onClick={() => setLost(false)}>
              Cancel
            </Button>
            <Button
              disabled={!reason || pending}
              onClick={() =>
                run(() => updateLeadAction({ id: leadId, stage: "lost", lost_reason: reason }), () => {
                  setCur("lost");
                  setLost(false);
                })
              }
            >
              Mark as lost
            </Button>
          </>
        }
      >
        <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} options={[{ value: "", label: "Pick a reason" }, ...LOST_REASONS.map((r) => ({ value: r, label: r }))]} />
      </Modal>
    </div>
  );
}

export function ValueField({ leadId, value }: { leadId: string; value: number | null }) {
  const [v, setV] = useState(value === null ? "" : String(value));
  const { error, run } = useAction();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <label htmlFor={`val-${leadId}`} className="text-label-sm text-secondary">
        Expected value (₹)
      </label>
      <input
        id={`val-${leadId}`}
        inputMode="numeric"
        value={v}
        onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, ""))}
        onBlur={() => {
          const n = v === "" ? null : Number(v);
          if (n !== value) run(() => updateLeadAction({ id: leadId, expected_value: n }));
        }}
        className="h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-body outline-none focus:border-accent focus:shadow-focus-accent"
      />
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function TagEditor({ leadId, tags }: { leadId: string; tags: string[] }) {
  const [list, setList] = useState(tags);
  const [draft, setDraft] = useState("");
  const { error, run } = useAction();
  const save = (next: string[]) => {
    setList(next);
    run(() => updateLeadAction({ id: leadId, tags: next }));
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-label-sm text-secondary">Tags</span>
      {list.map((t) => (
        <button key={t} type="button" onClick={() => save(list.filter((x) => x !== t))} aria-label={`Remove tag ${t}`} className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full bg-neutral-subtle px-2.5 text-label-sm text-neutral-fg hover:bg-hover">
          {t} <KpiIcon name="x" size={12} />
        </button>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && draft.trim()) {
            e.preventDefault();
            save([...new Set([...list, draft.trim().slice(0, 40)])]);
            setDraft("");
          }
        }}
        placeholder="+ Add"
        aria-label="Add tag"
        className="h-6 w-24 rounded-full bg-transparent px-2 text-label-sm outline-none placeholder:text-secondary focus:bg-subtle"
      />
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Leads table with multi-select + bulk bar (Figma 21)
// ---------------------------------------------------------------------------
export type LeadRow = { id: string; name?: string; cells: React.ReactNode; selected?: boolean };

/** Row "…" menu (same actions as the bulk bar, for one lead). */
function RowMenu({ name, isAdmin, onOpen, onFull, onOp, onDelete }: { name: string; isAdmin: boolean; onOpen: () => void; onFull: () => void; onOp: (k: "owner" | "stage" | "tag" | "follow_up") => void; onDelete: () => void }) {
  const { open, setOpen, anchorRef, panelRef } = useFloatingMenu<HTMLDivElement>();
  const items: { label: string; icon: KpiIconName; run: () => void; danger?: boolean }[] = [
    { label: "Open quick view", icon: "arrow-up-right", run: onOpen },
    { label: "Open full lead", icon: "arrow-up-right", run: onFull },
    { label: "Move stage", icon: "kanban", run: () => onOp("stage") },
    { label: "Assign owner", icon: "users-three", run: () => onOp("owner") },
    { label: "Add tag", icon: "tag", run: () => onOp("tag") },
    { label: "Set follow-up", icon: "bell", run: () => onOp("follow_up") },
    ...(isAdmin ? [{ label: "Delete lead", icon: "x" as KpiIconName, run: onDelete, danger: true }] : []),
  ];
  return (
    <div ref={anchorRef} className="inline-block">
      <button
        type="button"
        aria-label={`Manage ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex size-8 cursor-pointer items-center justify-center rounded-full text-tertiary hover:bg-subtle hover:text-primary"
      >
        <KpiIcon name="dots-three" size={18} />
      </button>
      {open ? (
        <FloatingPanel anchorRef={anchorRef} panelRef={panelRef} placement="bottom-end" role="menu" aria-label={`Manage ${name}`} className="flex w-52 flex-col rounded-lg p-1.5 text-left">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                it.run();
              }}
              className={cn("flex h-9 cursor-pointer items-center gap-2 rounded-md px-2.5 text-label-sm hover:bg-subtle", it.danger ? "text-danger" : "text-primary")}
            >
              <KpiIcon name={it.icon} size={16} />
              {it.label}
            </button>
          ))}
        </FloatingPanel>
      ) : null}
    </div>
  );
}

export function LeadsTable({ rows, header, team, isAdmin, activeId, query }: { rows: LeadRow[]; header: React.ReactNode; team: TeamLite[]; isAdmin: boolean; activeId?: string; query: string }) {
  const [sel, setSel] = useState<string[]>([]);
  const [op, setOp] = useState<null | "owner" | "stage" | "tag" | "follow_up">(null);
  const [val, setVal] = useState("");
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() + 86_400_000)));
  const { pending, error, run } = useAction();
  const router = useRouter();
  const all = rows.length > 0 && sel.length === rows.length;
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const apply = (opArg: Parameters<typeof bulkLeadsAction>[0]["op"]) =>
    run(() => bulkLeadsAction({ ids: sel, op: opArg }), () => {
      setSel([]);
      setOp(null);
      setVal("");
    });
  const actions: { k: NonNullable<typeof op>; label: string; icon: KpiIconName }[] = [
    { k: "owner", label: "Assign owner", icon: "users-three" },
    { k: "tag", label: "Add tag", icon: "tag" },
    { k: "stage", label: "Move stage", icon: "kanban" },
    { k: "follow_up", label: "Set follow-up", icon: "bell" },
  ];
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] border-collapse text-left">
          <thead>
            <tr className="border-b border-line text-label-sm text-tertiary">
              <th className="w-11 min-w-11 py-3 pr-3 pl-1">
                <input type="checkbox" aria-label="Select all leads" checked={all} onChange={() => setSel(all ? [] : rows.map((r) => r.id))} className="block size-4 cursor-pointer accent-ink" />
              </th>
              {header}
              <th className="w-10 py-3" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const on = sel.includes(r.id);
              return (
                <tr
                  key={r.id}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("a,button,input,label")) return;
                    router.push(`/kpi/leads?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(query)), lead: r.id })}`, { scroll: false });
                  }}
                  className={cn("cursor-pointer border-b border-line align-middle transition-colors last:border-0 hover:bg-subtle", (on || activeId === r.id) && "bg-accent-subtle hover:bg-accent-subtle", activeId === r.id && "shadow-[inset_3px_0_0_var(--color-accent)]")}
                >
                  <td className="w-11 min-w-11 py-3 pr-3 pl-1">
                    <input type="checkbox" aria-label="Select lead" checked={on} onChange={() => toggle(r.id)} className="block size-4 cursor-pointer accent-ink" />
                  </td>
                  {r.cells}
                  <td className="py-3 pr-1 text-right">
                    <RowMenu
                      name={r.name ?? "this lead"}
                      isAdmin={isAdmin}
                      onOpen={() => router.push(`/kpi/leads?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(query)), lead: r.id })}`, { scroll: false })}
                      onFull={() => router.push(`/kpi/leads/${r.id}`)}
                      onOp={(k) => {
                        setSel([r.id]);
                        setOp(k);
                      }}
                      onDelete={() => {
                        if (!confirm(`Delete ${r.name}? This can't be undone.`)) return;
                        run(() => bulkLeadsAction({ ids: [r.id], op: { kind: "delete" } }), () => setSel([]));
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sel.length ? (
        <div className="sticky bottom-4 z-30 mx-auto flex w-fit max-w-full flex-wrap items-center gap-2 rounded-full bg-ink py-2.5 pr-3 pl-4 text-on-ink shadow-toast">
          <span className="text-label">{sel.length} selected</span>
          <span className="h-5 w-px bg-ink-raised" />
          {actions.map((a) => (
            <button key={a.k} type="button" onClick={() => setOp(a.k)} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-ink-raised px-3 text-label-sm hover:bg-line-on-ink">
              <KpiIcon name={a.icon} size={16} />
              {a.label}
            </button>
          ))}
          {isAdmin ? (
            <button type="button" disabled={pending} onClick={() => confirm(`Delete ${sel.length} lead(s)? This can't be undone.`) && apply({ kind: "delete" })} className="h-8 cursor-pointer px-2 text-label-sm text-danger hover:underline">
              Delete
            </button>
          ) : null}
          <button type="button" aria-label="Clear selection" onClick={() => setSel([])} className="flex size-8 cursor-pointer items-center justify-center rounded-full text-on-ink-muted hover:text-on-ink">
            <KpiIcon name="x" size={18} />
          </button>
        </div>
      ) : null}
      <Modal
        open={op !== null}
        onClose={() => setOp(null)}
        width={440}
        title={actions.find((a) => a.k === op)?.label ?? ""}
        subtitle={`For ${sel.length} selected lead${sel.length === 1 ? "" : "s"}.`}
        footer={
          <>
            <span className="flex-1" />
            <Button variant="secondary" onClick={() => setOp(null)}>
              Cancel
            </Button>
            <Button
              disabled={pending || (op !== "follow_up" && op !== "owner" && !val)}
              onClick={() => {
                if (op === "owner") apply({ kind: "owner", owner_id: val || null });
                if (op === "stage") apply({ kind: "stage", stage: val as Stage });
                if (op === "tag") apply({ kind: "tag", tag: val });
                if (op === "follow_up") apply({ kind: "follow_up", due_at: fromLocalInput(when), type: "call", title: val || "Follow up" });
              }}
            >
              {pending ? "Applying…" : "Apply"}
            </Button>
          </>
        }
      >
        {op === "owner" ? <Select label="Owner" value={val} onChange={(e) => setVal(e.target.value)} options={[{ value: "", label: "Unassigned" }, ...team.map((t) => ({ value: t.id, label: t.full_name || t.email }))]} /> : null}
        {op === "stage" ? <Select label="Stage" value={val} onChange={(e) => setVal(e.target.value)} options={[{ value: "", label: "Pick a stage" }, ...STAGES.filter((s) => s !== "lost").map((s) => ({ value: s, label: STAGE_LABEL[s] }))]} /> : null}
        {op === "tag" ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="bulk-tag" className="text-label-sm text-secondary">
              Tag
            </label>
            <input id="bulk-tag" value={val} onChange={(e) => setVal(e.target.value)} maxLength={40} className="h-11 rounded-sm border border-line-strong px-3" />
          </div>
        ) : null}
        {op === "follow_up" ? (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="bulk-when" className="text-label-sm text-secondary">
                When
              </label>
              <input id="bulk-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="h-11 rounded-sm border border-line-strong px-3" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="bulk-title" className="text-label-sm text-secondary">
                What to do
              </label>
              <input id="bulk-title" value={val} onChange={(e) => setVal(e.target.value)} placeholder="Follow up" maxLength={300} className="h-11 rounded-sm border border-line-strong px-3" />
            </div>
          </>
        ) : null}
        <ErrorText>{error}</ErrorText>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------------------
// CSV import
// ---------------------------------------------------------------------------
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

export function ImportCsvButton() {
  const [msg, setMsg] = useState<string | null>(null);
  const { pending, error, run } = useAction();
  return (
    <label className={cn("inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-label hover:bg-subtle", pending && "opacity-60")}>
      <KpiIcon name="download-simple" size={16} />
      {pending ? "Importing…" : "Import CSV"}
      <input
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (file.size > 1_000_000) return setMsg("That file is over 1 MB. Split it into smaller files.");
          const rows = parseCsv(await file.text());
          const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
          const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h.includes(n)));
          const ix = { name: col("name"), phone: col("phone", "mobile"), email: col("email"), company: col("company", "business"), source: col("source"), service: col("service", "interest") };
          if (ix.name < 0) return setMsg("The first row needs a “Name” column (and Phone or Email).");
          const data = rows.slice(1, 501).map((r) => ({
            name: (r[ix.name] ?? "").trim(),
            phone: ix.phone >= 0 ? r[ix.phone]?.trim() : undefined,
            email: ix.email >= 0 ? r[ix.email]?.trim() : undefined,
            company: ix.company >= 0 ? r[ix.company]?.trim() : undefined,
            source: ix.source >= 0 ? r[ix.source]?.trim() : undefined,
            service: ix.service >= 0 ? r[ix.service]?.trim() : undefined,
          })).filter((r) => r.name);
          run(() => importLeadsAction({ rows: data }), (r) => {
            const d = r.ok ? r.data : undefined;
            setMsg(`Added ${d?.added ?? 0} lead(s)${d?.skipped ? `, skipped ${d.skipped} without phone or email` : ""}.`);
          });
        }}
      />
      {msg || error ? (
        <span role="status" className="sr-only">
          {msg ?? error}
        </span>
      ) : null}
      {msg || error ? <span className="fixed right-4 bottom-4 z-50 rounded-md bg-ink px-4 py-3 text-body-sm text-on-ink shadow-toast" onClick={() => setMsg(null)}>{msg ?? error}</span> : null}
    </label>
  );
}
