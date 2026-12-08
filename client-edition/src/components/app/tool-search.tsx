"use client";

import { useRouter } from "next/navigation";
import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import { cn } from "@/components/ui/cn";
import { Icon, type IconName } from "@/components/ui/icon";
import { searchLeadsAction, type LeadHit } from "@/app/kpi/actions";
import { MODULES, moduleBadge, toolHref, type ToolLink } from "@/lib/modules";
import { Kbd } from "./kbd";
import { anchorClass, panelClass } from "./menu";
import { usePopover } from "./use-popover";

type Option = {
  id: string;
  label: string;
  meta: string;
  icon: IconName | null;
  target: ToolLink;
  keywords: string;
  lead?: boolean;
};

const subscribeNoop = () => () => {};
const isApplePlatform = () => /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

/**
 * Figma Topbar search ("Search tools and settings", ⌘K). A combobox that filters the tools
 * (and, for admins, the admin area) and jumps to the chosen one. ⌘K / Ctrl+K focuses it.
 * From 2 characters it also finds KPI Tracker leads by name, company, email or phone and opens
 * the lead's quick view.
 */
export function ToolSearch({
  isAdmin,
  className,
}: {
  isAdmin: boolean;
  className?: string;
}) {
  const router = useRouter();
  const { open, setOpen, rootRef, onBlur } = usePopover();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [hits, setHits] = useState<{ q: string; leads: LeadHit[] }>({
    q: "",
    leads: [],
  });
  const listId = useId();
  // Server render and first paint assume ⌘ (the Figma label); other platforms switch to Ctrl after hydration.
  const apple = useSyncExternalStore(
    subscribeNoop,
    isApplePlatform,
    () => true,
  );

  const options = useMemo<Option[]>(() => {
    const all: Option[] = MODULES.map((m) => ({
      id: m.slug,
      label: m.name,
      meta: moduleBadge(m).label,
      icon: m.cardIcon,
      target: toolHref(m),
      keywords: `${m.name} ${m.description}`.toLowerCase(),
    }));
    if (isAdmin) {
      all.push({
        id: "admin",
        label: "PIN & recovery",
        meta: "Settings",
        icon: null,
        target: { href: "/admin/settings", external: false },
        keywords: "admin settings pin change recovery code security",
      });
    }
    const q = query.trim().toLowerCase();
    if (!q) return all;
    const terms = q.split(/\s+/);
    const tools = all.filter((o) => terms.every((t) => o.keywords.includes(t)));
    const leads: Option[] =
      hits.q === query.trim()
        ? hits.leads.map((l) => ({
            id: `lead-${l.id}`,
            label: l.name,
            meta: l.meta,
            icon: "users-three",
            target: { href: `/kpi/leads?lead=${l.id}`, external: false },
            keywords: "",
            lead: true,
          }))
        : [];
    return [...tools, ...leads];
  }, [query, isAdmin, hits]);

  // Lead lookup, 250 ms after typing stops.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      searchLeadsAction(q)
        .then((leads) => live && setHits({ q, leads }))
        .catch(() => live && setHits({ q, leads: [] }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  const activeIndex = Math.min(active, Math.max(options.length - 1, 0));

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setOpen]);

  function choose(o: Option | undefined) {
    if (!o) return;
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
    if (o.target.external)
      window.open(o.target.href, "_blank", "noopener,noreferrer");
    else router.push(o.target.href);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const n = options.length;
      if (!n) return;
      setActive((activeIndex + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Enter") {
      if (open && options.length) {
        e.preventDefault();
        choose(options[activeIndex]);
      }
    } else if (e.key === "Escape" && !open && query) {
      setQuery("");
    }
  }

  const expanded = open;
  const activeId =
    expanded && options[activeIndex]
      ? `${listId}-${options[activeIndex].id}`
      : undefined;

  return (
    <div
      ref={rootRef}
      onBlur={onBlur}
      className={cn(anchorClass, "min-w-0", className)}
    >
      <label className="flex h-10 w-full min-w-0 cursor-text items-center gap-2.5 rounded-full border border-line bg-surface pr-1.25 pl-3.25 transition-[border-color,box-shadow] duration-150 focus-within:border-accent focus-within:shadow-focus-accent">
        <Icon name="magnifying-glass" />
        <span className="sr-only">Search tools, settings and leads</span>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          aria-keyshortcuts="Meta+K Control+K"
          autoComplete="off"
          spellCheck={false}
          maxLength={80}
          placeholder="Search tools, settings and leads"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="h-5 min-w-0 flex-1 bg-transparent text-body text-primary outline-none placeholder:text-tertiary max-sm:text-[16px] [&::-webkit-search-cancel-button]:hidden"
        />
        <Kbd className="max-md:hidden">{apple ? "⌘K" : "Ctrl K"}</Kbd>
      </label>

      <div
        id={listId}
        role="listbox"
        aria-label="Tools and leads"
        hidden={!expanded}
        className={cn(panelClass, "right-auto left-0 w-full min-w-72")}
      >
        {options.length === 0 ? (
          <p
            role="presentation"
            className="px-0 py-1 text-body-sm text-secondary"
          >
            No tools or leads match “{query.trim()}”.
          </p>
        ) : (
          options.map((o, i) => (
            <Fragment key={o.id}>
              {o.lead && !options[i - 1]?.lead ? (
                <p
                  role="presentation"
                  className="mt-1 border-t border-line pt-2 text-caption text-tertiary"
                >
                  Leads
                </p>
              ) : null}
              <div
                id={`${listId}-${o.id}`}
                role="option"
                aria-selected={i === activeIndex}
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => setActive(i)}
                onClick={() => choose(o)}
                className={cn(
                  "-mx-1.5 flex cursor-pointer items-center gap-2.5 rounded-2xs px-1.5 py-1.5",
                  i === activeIndex && "bg-hover",
                )}
              >
                {o.icon ? (
                  <Icon name={o.icon} />
                ) : (
                  <span aria-hidden className="size-5 shrink-0" />
                )}
                <span className="min-w-0 flex-1 truncate text-label text-primary">
                  {o.label}
                </span>
                <span className="shrink-0 text-caption text-secondary">
                  {o.meta}
                  {o.target.external ? (
                    <span className="sr-only">, opens in a new tab</span>
                  ) : null}
                </span>
              </div>
            </Fragment>
          ))
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {expanded
          ? `${options.length} result${options.length === 1 ? "" : "s"}`
          : ""}
      </p>
    </div>
  );
}
