"use client";

import { useEffect, useId, useRef, useState } from "react";
import { logoutAction } from "@/app/actions/auth";
import { cn } from "@/components/ui/cn";
import { Icon, type IconName } from "@/components/ui/icon";

export type SwitcherEntry = { slug: string; name: string; href: string; external: boolean; live: boolean; current: boolean; icon: IconName; kind: "tool" | "integrations" };

/**
 * The 9-dot app switcher, styled like the LinkedIn OS toolbar menu (Figma "Linkedin OS v2" App
 * toolbar 425:41287; "EA · App switcher · KPI Tracker added"): "Your tools", the tools with the
 * current one ticked and the unfinished ones marked "Soon", API Integrations, then Logout.
 * Items come from switcherItems() in src/lib/modules.ts, the same list every tool shows.
 */
export function AppSwitcher({ items, tone = "light" }: { items: SwitcherEntry[]; tone?: "light" | "ink" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const tools = items.filter((i) => i.kind === "tool");
  const integrations = items.filter((i) => i.kind === "integrations");

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Switch app"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none transition-colors focus-visible:shadow-focus-ring",
          // Light (header): 40px hit area around the 24px icon, -8px margins so the icon sits 12px after the profile pill (Figma 552:4084).
          tone === "ink" ? "text-on-ink hover:bg-ink-raised aria-expanded:bg-ink-raised" : "-m-2 hover:bg-hover aria-expanded:bg-hover",
        )}
      >
        {tone === "ink" ? <DotGrid /> : <Icon name="dot-grid" size={24} />}
      </button>
      {open ? (
        <div id={menuId} role="menu" aria-label="Switch app" className="absolute top-full right-0 z-50 mt-2 flex w-[300px] flex-col gap-1 rounded-xl bg-surface p-3 text-primary shadow-float">
          <p className="px-2 pt-1 pb-1.5 text-body-sm text-tertiary">Your tools</p>
          {tools.map((t) => (
            <Row key={t.slug} item={t} onPick={() => setOpen(false)} />
          ))}
          <div role="separator" className="my-1 h-px bg-line" />
          {integrations.map((t) => (
            <Row key={t.slug} item={t} onPick={() => setOpen(false)} />
          ))}
          <div role="separator" className="my-1 h-px bg-line" />
          <form action={logoutAction} className="contents">
            <button type="submit" role="menuitem" className="flex h-[52px] w-full cursor-pointer items-center gap-3 rounded-md px-2 text-left text-label text-danger-fg outline-none hover:bg-danger-subtle focus-visible:shadow-focus-ring">
              <span className="flex size-10 items-center justify-center rounded-sm bg-danger-subtle">
                <Icon name="sign-out" size={20} />
              </span>
              Logout
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

function Row({ item, onPick }: { item: SwitcherEntry; onPick: () => void }) {
  const cls = cn(
    "flex h-[52px] w-full items-center gap-3 rounded-md border px-2 text-label outline-none transition-colors focus-visible:shadow-focus-ring",
    item.current ? "border-lime bg-lime-subtle" : "border-transparent hover:bg-subtle",
  );
  const body = (
    <>
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-sm", item.current ? "bg-lime" : "bg-subtle")}>
        <Icon name={item.icon} size={20} />
      </span>
      <span className="flex-1 truncate">{item.name}</span>
      {item.current ? (
        <svg width="18" height="18" viewBox="0 0 20 20" aria-label="Current app" role="img">
          <path d="M17.94 6.07 7.94 16.07a.63.63 0 0 1-.88 0l-4.38-4.38a.63.63 0 1 1 .88-.88L7.5 14.74l9.56-9.56a.63.63 0 1 1 .88.89Z" fill="currentColor" />
        </svg>
      ) : !item.live ? (
        <span className="text-body-sm text-tertiary">Soon</span>
      ) : null}
    </>
  );
  if (item.current) {
    return (
      <span role="menuitem" aria-current="page" className={cls}>
        {body}
      </span>
    );
  }
  return (
    <a role="menuitem" href={item.href} onClick={onPick} {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={cls}>
      {body}
    </a>
  );
}

/** 3×3 dots in currentColor, for the dark sidebar bar on small screens. */
function DotGrid() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
      {[5, 12, 19].flatMap((y) => [5, 12, 19].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.2" fill="currentColor" />))}
    </svg>
  );
}
