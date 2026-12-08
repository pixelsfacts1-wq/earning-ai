"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { dueRemindersAction, snoozeFollowUpAction, type DueReminder } from "@/app/kpi/actions";
import { Button } from "@/components/ui/button";
import { durationText } from "@/lib/kpi/model";
import { LogFollowUpDialog, type FollowUpLite } from "./dialogs";
import { KpiIcon } from "./kpi-icon";

/**
 * Figma 12 · Reminder pop-up. Polls the caller's overdue follow-ups every 30 s. Each overdue
 * follow-up shows a pop-up; closing it (×) only hides it until the repeat interval has passed
 * (Settings → Reminder rules, default 5 min). It stops for good only when the follow-up is
 * logged, snoozed, or the lead is closed (all server-side state). Each lead is separate.
 */
const POLL_MS = 30_000;
const STORE = "kpi:reminder-hidden";

function readHidden(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}
function writeHidden(v: Record<string, number>) {
  try {
    localStorage.setItem(STORE, JSON.stringify(v));
  } catch {
    /* private mode: hide only for this page view */
  }
}
function inQuietHours([start, end]: [string, string]) {
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const [s, e] = [start, end].map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)));
  return s > e ? mins >= s || mins < e : mins >= s && mins < e;
}
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(880, ctx.currentTime);
    o.frequency.setValueAtTime(1320, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.5);
    setTimeout(() => ctx.close(), 800);
  } catch {
    /* audio blocked until the user interacts with the page */
  }
}

export function ReminderCenter() {
  const [items, setItems] = useState<DueReminder[]>([]);
  const [intervalMin, setIntervalMin] = useState(5);
  const [hidden, setHidden] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const [logging, setLogging] = useState<FollowUpLite | null>(null);
  const shownRef = useRef<Set<string>>(new Set());
  const rules = useRef({ sound: true, browser: true, quiet: ["21:00", "09:00"] as [string, string] });

  const poll = useCallback(async () => {
    try {
      const r = await dueRemindersAction();
      if (!r) return;
      setItems(r.reminders);
      setIntervalMin(r.intervalMin);
      rules.current = { sound: r.sound, browser: r.browser, quiet: r.quiet };
    } catch {
      /* offline: keep what we have */
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    setHidden(readHidden());
    void poll();
    const p = setInterval(poll, POLL_MS);
    const t = setInterval(() => setNow(Date.now()), 1000);
    const onFocus = () => void poll();
    const onClosed = (e: Event) => setItems((xs) => xs.filter((x) => x.id !== (e as CustomEvent<string>).detail));
    window.addEventListener("focus", onFocus);
    window.addEventListener("kpi:follow-up-closed", onClosed);
    return () => {
      clearInterval(p);
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("kpi:follow-up-closed", onClosed);
    };
  }, [poll]);

  const repeatMs = intervalMin * 60_000;
  const visible = items.filter((i) => !hidden[i.id] || now - hidden[i.id] >= repeatMs);

  // Chime + browser notification whenever a pop-up (re)appears.
  const visibleKey = visible.map((v) => `${v.id}:${hidden[v.id] ?? 0}`).join("|");
  useEffect(() => {
    const fresh = visible.filter((v) => !shownRef.current.has(`${v.id}:${hidden[v.id] ?? 0}`));
    if (!fresh.length) return;
    fresh.forEach((v) => shownRef.current.add(`${v.id}:${hidden[v.id] ?? 0}`));
    const quiet = inQuietHours(rules.current.quiet);
    if (!quiet && rules.current.sound) chime();
    if (!quiet && rules.current.browser && document.hidden && "Notification" in window && Notification.permission === "granted") {
      const f = fresh[0];
      new Notification(`Follow-up overdue · ${f.leadName}`, { body: f.title, tag: `kpi-${f.id}` });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey]);

  function hide(...ids: string[]) {
    const next = { ...readHidden(), ...Object.fromEntries(ids.map((id) => [id, now])) };
    for (const k of Object.keys(next)) if (!items.some((i) => i.id === k)) delete next[k];
    writeHidden(next);
    setHidden(next);
  }

  async function snooze(id: string) {
    setItems((xs) => xs.filter((x) => x.id !== id));
    await snoozeFollowUpAction({ id, minutes: 30 });
    void poll();
  }

  const stack = logging ? [] : visible.slice(0, 3);
  return (
    <>
      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(400px,calc(100vw-32px))] flex-col gap-3">
        {stack.map((r) => {
          const late = now - Date.parse(r.dueAt);
          return (
            <div key={r.id} role="alertdialog" aria-label={`Follow-up overdue: ${r.leadName}`} className="pointer-events-auto flex flex-col gap-3 rounded-lg bg-ink p-4 text-on-ink shadow-toast">
              <div className="flex items-center gap-2.5">
                <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-lime text-on-lime">
                  <KpiIcon name="bell" size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-label-sm text-lime">Follow-up overdue · {durationText(late)}</p>
                  <p className="truncate text-label">{r.title}</p>
                  <p className="font-mono text-mono-sm text-on-ink-muted">Repeats every {intervalMin} min until logged</p>
                </div>
                <Link
                  href={`/kpi/leads/${r.leadId}`}
                  aria-label={`Open ${r.leadName}`}
                  title="Open lead"
                  className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-on-ink-muted hover:bg-ink-raised hover:text-on-ink"
                >
                  <KpiIcon name="arrow-up-right" size={18} />
                </Link>
                <button type="button" aria-label="Hide for now" onClick={() => hide(r.id)} className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-on-ink-muted hover:bg-ink-raised hover:text-on-ink">
                  <KpiIcon name="x" size={18} />
                </button>
              </div>
              <p className="text-body-sm text-on-ink-muted">
                {r.leadName}
                {r.lastNote ? ` · “${r.lastNote}”` : ""}
                {r.phone ? ` · ${r.phone}` : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="accent" size="sm" onClick={() => setLogging({ id: r.id, leadName: r.leadName, title: r.title, dueAt: r.dueAt, type: r.type })}>
                  <KpiIcon name="check" size={16} />
                  Log follow-up
                </Button>
                <Button variant="secondary" size="sm" onClick={() => snooze(r.id)}>
                  <KpiIcon name="clock" size={16} />
                  Snooze 30 min
                </Button>
                {r.phone ? (
                  <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-label-sm text-on-ink-muted hover:text-on-ink">
                    <KpiIcon name="phone" size={16} />
                    Call
                  </a>
                ) : null}
              </div>
            </div>
          );
        })}
        {stack.length > 1 || visible.length > 3 ? (
          <div className="flex items-center justify-end gap-2">
            {stack.length > 1 ? (
              <button
                type="button"
                onClick={() => hide(...visible.map((v) => v.id))}
                title={`Hide all reminders for ${intervalMin} min`}
                className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-label-sm text-on-ink shadow-toast outline-none hover:bg-ink-raised focus-visible:shadow-focus-ring"
              >
                <KpiIcon name="x" size={14} />
                Close all
              </button>
            ) : null}
            {visible.length > 3 ? <p className="pointer-events-auto rounded-full bg-ink px-3 py-1 text-label-sm text-on-ink shadow-toast">+{visible.length - 3} more overdue</p> : null}
          </div>
        ) : null}
      </div>
      <LogFollowUpDialog
        key={logging?.id ?? "none"}
        open={Boolean(logging)}
        item={logging}
        onSaved={(id) => setItems((xs) => xs.filter((x) => x.id !== id))}
        onClose={() => {
          setLogging(null);
          void poll();
        }}
      />
    </>
  );
}
