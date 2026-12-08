"use client";

import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import {
  addCustomIntegrationAction,
  saveIntegrationAction,
  testIntegrationAction,
  type TestResult,
} from "@/app/admin/integrations/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { FloatingPanel } from "@/components/ui/floating";
import { Icon } from "@/components/ui/icon";
import {
  APPS,
  CATEGORIES,
  CATEGORY_INFO,
  PROVIDERS,
  connectionsOf,
  formatMs,
  type AppSlug,
  type BuiltinProvider,
  type Category,
  type ConnectionType,
} from "@/lib/integrations/catalog";
import { defaultAuthHeader } from "@/lib/integrations/connection";
import type { McpTool } from "@/lib/integrations/mcp-parse";
import type { AdminIntegrationView } from "@/lib/integrations/store";
import { FieldBox, TextInput, Toggle, inputClasses } from "./form";
import { ACTION_ERRORS } from "./messages";
import { DialogHeader, Modal } from "./modal";

/** Lead data presets (Figma "Provider preset" chips). "custom" = any API or MCP server. */
export const LEAD_PRESETS = ["apollo", "instantly", "heyreach", "exa", "custom"] as const;
export type Preset = (typeof LEAD_PRESETS)[number];

/** Apps listed under "Used by" for lead data (Figma LS02–LS10); other categories list every app. */
const LEAD_APPS: AppSlug[] = ["linkedin-os", "prospect-os", "seo-os"];

/** A tool name that looks like a people / lead search (pre-selected after discovery). */
const LEAD_TOOL = /search|find|lead|people|prospect|contact/i;

type Busy = "test" | "save" | "discover" | null;

/**
 * Figma "Dialog/Add API" (71:4130) extended for lead sources ("Nov 15 · Lead sources (Earning
 * AI)" LS02–LS10): Name + Category, Connection type (API | MCP), Provider preset (lead data),
 * auth header + write-only key, Base URL (API) or MCP server URL + "Tool for lead search" with
 * Discover tools (MCP), Used by, and the testing / works / rejected / discovering / tools found /
 * unreachable states. `edit` reopens a saved MCP connection (the key stays saved unless replaced).
 */
export function AddApiDialog({
  onCancel,
  onDone,
  initialCategory = "custom",
  initialPreset,
  edit,
  onDisconnect,
}: {
  onCancel: () => void;
  /** Edit mode: opens the Disconnect confirmation. */
  onDisconnect?: () => void;
  onDone: (message: { title: string; body: string }) => void;
  initialCategory?: Category;
  initialPreset?: Preset;
  edit?: AdminIntegrationView;
}) {
  const titleId = useId();
  const descId = useId();
  const nameId = useId();
  const catId = useId();
  const headerId = useId();
  const keyId = useId();
  const urlId = useId();
  const toolId = useId();
  const toolListId = useId();
  const keyRef = useRef<HTMLInputElement>(null);

  const editPreset: Preset | undefined = edit ? (edit.provider === "custom" ? "custom" : (edit.provider as Preset)) : undefined;
  const startPreset: Preset | null = editPreset ?? initialPreset ?? (initialCategory === "lead_data" ? "custom" : null);
  const startBuiltin = startPreset && startPreset !== "custom" ? startPreset : null;
  const startConnection: ConnectionType = edit?.connection ?? "api";

  const [preset, setPreset] = useState<Preset | null>(startPreset);
  const builtin: BuiltinProvider | null = preset && preset !== "custom" ? preset : null;
  const def = builtin ? PROVIDERS[builtin] : null;
  const [category, setCategory] = useState<Category>(edit?.category ?? (startBuiltin ? PROVIDERS[startBuiltin].category : initialCategory));
  const [name, setName] = useState(edit?.name ?? (startBuiltin ? PROVIDERS[startBuiltin].name : ""));
  const [connection, setConnection] = useState<ConnectionType>(startConnection);
  const [header, setHeader] = useState(edit ? "" : startBuiltin ? (PROVIDERS[startBuiltin].authHeader ?? "Authorization") : "Authorization");
  const [key, setKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [url, setUrl] = useState(edit?.baseUrl ?? "");
  const [usedBy, setUsedBy] = useState<AppSlug[]>(edit?.usedBy ?? (category === "lead_data" ? ["linkedin-os"] : []));
  const [tools, setTools] = useState<McpTool[] | null>(edit?.tool ? [{ name: edit.tool, description: "", readOnly: false }] : null);
  const [tool, setTool] = useState<string>(edit?.tool ?? "");
  const [toolsOpen, setToolsOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [test, setTest] = useState<{ result: TestResult; kind: ConnectionType } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [, startTransition] = useTransition();

  const leadData = category === "lead_data";
  const options = builtin ? connectionsOf(builtin) : (["api", "mcp"] as ConnectionType[]);
  const isMcp = connection === "mcp";
  const label = name.trim() || def?.name || "this API";
  const apps = leadData ? APPS.filter((a) => LEAD_APPS.includes(a.slug)) : APPS;
  // Built-ins in API mode always go to their own host with their own header.
  const fixedApi = Boolean(builtin) && !isMcp;
  const effectiveHeader = fixedApi ? (def?.authHeader ?? "Authorization") : header.trim() || (edit ? "saved" : builtin ? defaultAuthHeader(builtin) : "Authorization");
  const baseUrlShown = fixedApi ? `https://${def!.defaultBaseUrl}` : url;
  const canSave = busy === null && (!isMcp || Boolean(tool));
  const urlLabel = def?.mcpUrlLabel ? "Connection URL (per workspace)" : "MCP server URL";

  function reset() {
    setTest(null);
    setProblem(null);
    setErrors({});
  }

  function choosePreset(p: Preset) {
    if (edit) return;
    reset();
    setPreset(p);
    setTools(null);
    setTool("");
    if (p === "custom") {
      setName("");
      setHeader("Authorization");
      setUrl("");
      return;
    }
    const d = PROVIDERS[p];
    const nextConn = connectionsOf(p).includes(connection) ? connection : "api";
    setName(d.name);
    setCategory(d.category);
    setConnection(nextConn);
    setHeader(d.authHeader ?? "Authorization");
    setUrl(nextConn === "mcp" ? (d.mcpUrl ?? "") : "");
  }

  function chooseConnection(c: ConnectionType) {
    if (!options.includes(c) || c === connection) return;
    reset();
    setConnection(c);
    setTools(null);
    setTool("");
    if (edit) return;
    setUrl(c === "mcp" ? (def?.mcpUrl ?? "") : "");
    if (def) setHeader(def.authHeader ?? "Authorization");
  }

  /** One server action for test / discover / save, picked by preset and edit mode. */
  async function call(mode: "test" | "save") {
    const common = { key: key.trim(), connection, header: fixedApi ? "" : header.trim(), tool: mode === "save" ? tool : "" };
    const baseUrl = fixedApi ? "" : url.trim();
    if (builtin || edit) {
      const target = edit ? edit.target : { kind: "builtin" as const, provider: builtin! };
      if (mode === "test") return testIntegrationAction({ target, ...common, baseUrl });
      return saveIntegrationAction({ target, ...common, baseUrl, defaultModel: "", usedBy });
    }
    return addCustomIntegrationAction({ name, category, ...common, baseUrl, usedBy, testOnly: mode === "test" });
  }

  function run(mode: Exclude<Busy, null>) {
    reset();
    if (!edit && !key.trim()) {
      setErrors({ key: "Paste a key first." });
      keyRef.current?.focus();
      return;
    }
    setBusy(mode);
    startTransition(async () => {
      try {
        const res = await call(mode === "save" ? "save" : "test");
        if (mode === "save" && res.ok) {
          onDone({
            title: edit ? `${label} updated` : `${"name" in res ? res.name : label} added`,
            body: isMcp
              ? `Connected through its MCP server; ${tool} finds leads.${usedBy.includes("linkedin-os") ? " LinkedIn OS lists it in the Lead source menu." : ""}`
              : "The key passed its test and is stored encrypted.",
          });
          return;
        }
        const result = "test" in res ? res.test : undefined;
        if (result) {
          setTest({ result, kind: connection });
          if (!result.ok && result.fieldMessage) setErrors({ key: result.fieldMessage });
          if (result.ok && result.tools) {
            const found = result.tools;
            setTools(found);
            setTool((cur) => found.find((t) => t.name === cur)?.name ?? found.find((t) => LEAD_TOOL.test(t.name))?.name ?? found[0]?.name ?? "");
          }
        }
        if (!res.ok) {
          if (res.fieldErrors) setErrors((e) => ({ ...e, ...res.fieldErrors }));
          if (res.error !== "test_failed" && !res.fieldErrors) setProblem(ACTION_ERRORS[res.error]);
        }
      } catch {
        setProblem(ACTION_ERRORS.failed);
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <Modal labelledBy={titleId} describedBy={descId} onClose={onCancel} width={560}>
      <DialogHeader
        titleId={titleId}
        descriptionId={descId}
        icon={
          <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-subtle">
            <Icon name="api/plugs-connected-accent" />
          </div>
        }
        title={edit ? `Manage ${edit.name}` : "Add an API"}
        subtitle="Connect a service by API key or MCP server."
        onClose={onCancel}
      />
      <form
        className="flex w-full flex-col gap-3.5 px-6 pt-3.5 pb-5 max-sm:px-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) run("save");
        }}
        noValidate
      >
        {/* Row · name */}
        <div className="flex w-full items-start gap-3 max-sm:flex-col">
          <WithError error={errors.name}>
            <FieldBox id={nameId} label="Name" invalid={Boolean(errors.name)}>
              <TextInput
                id={nameId}
                value={name}
                onChange={(e) => setName(e.target.value)}
                readOnly={Boolean(builtin) || Boolean(edit)}
                placeholder={leadData ? "Company CRM" : "Northlane CRM"}
                maxLength={60}
                autoComplete="off"
                data-autofocus={!builtin && !edit ? true : undefined}
                aria-invalid={errors.name ? true : undefined}
              />
            </FieldBox>
          </WithError>
          <FieldBox id={catId} label="Category" leading="api/tag" trailing="api/caret-down-sm" className="w-full">
            <select
              id={catId}
              value={category}
              disabled={Boolean(builtin) || Boolean(edit)}
              onChange={(e) => {
                const c = e.target.value as Category;
                setCategory(c);
                setPreset(c === "lead_data" ? "custom" : null);
                setUsedBy(c === "lead_data" ? ["linkedin-os"] : []);
              }}
              className={`${inputClasses} -my-0.5 cursor-pointer appearance-none disabled:cursor-default`}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_INFO[c].label}
                </option>
              ))}
            </select>
          </FieldBox>
        </div>

        {/* Row · type: Connection type (API | MCP) + Provider preset */}
        <div className="flex w-full flex-wrap items-end gap-4">
          <div className="flex shrink-0 flex-col gap-1.5">
            <span id={`${titleId}-conn`} className="text-label-sm whitespace-nowrap text-secondary">
              Connection type
            </span>
            <div role="radiogroup" aria-labelledby={`${titleId}-conn`} className="flex items-start gap-1 rounded-full bg-subtle p-1">
              {(["api", "mcp"] as const).map((c) => {
                const on = connection === c;
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!options.includes(c) || busy !== null}
                    title={!options.includes(c) ? `${def?.name ?? "This provider"} connects by API key only` : undefined}
                    onClick={() => chooseConnection(c)}
                    className={cn(
                      "flex h-9 cursor-pointer items-center justify-center rounded-full px-4 text-body outline-none transition-colors duration-150 focus-visible:shadow-focus-ring disabled:cursor-not-allowed",
                      on ? "bg-ink text-on-ink" : "text-secondary hover:text-primary disabled:opacity-50 disabled:hover:text-secondary",
                    )}
                  >
                    {c.toUpperCase()}
                  </button>
                );
              })}
            </div>
          </div>
          {leadData && !edit ? (
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span id={`${titleId}-preset`} className="text-label-sm whitespace-nowrap text-secondary">
                Provider preset
              </span>
              <div role="radiogroup" aria-labelledby={`${titleId}-preset`} className="flex flex-wrap items-start gap-1.5">
                {LEAD_PRESETS.map((p) => {
                  const on = preset === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={busy !== null}
                      onClick={() => choosePreset(p)}
                      className={cn(
                        "flex cursor-pointer items-center rounded-full border px-3 py-[5px] text-label-sm whitespace-nowrap outline-none transition-colors duration-150 focus-visible:shadow-focus-ring",
                        on ? "border-transparent bg-ink text-on-ink" : "border-line bg-surface text-primary hover:bg-hover",
                      )}
                    >
                      {p === "custom" ? "Custom" : PROVIDERS[p].name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        {isMcp ? (
          <WithError error={errors.baseUrl}>
            <FieldBox id={urlId} label={urlLabel} leading="api/link-simple" invalid={Boolean(errors.baseUrl)}>
              <TextInput
                id={urlId}
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setTools(null);
                  setTool("");
                }}
                placeholder={def?.mcpUrlLabel ?? "https://mcp.example.com/mcp"}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                maxLength={300}
                aria-invalid={errors.baseUrl ? true : undefined}
              />
            </FieldBox>
          </WithError>
        ) : null}

        {/* Row · key: auth header + write-only key */}
        <div className="flex w-full items-start gap-3 max-sm:flex-col">
          <WithError error={errors.header} className="w-[150px] shrink-0 max-sm:w-full">
            <FieldBox id={headerId} label="Auth header" invalid={Boolean(errors.header)}>
              <TextInput
                id={headerId}
                value={fixedApi ? (def?.authHeader ?? "Authorization") : header}
                onChange={(e) => setHeader(e.target.value)}
                readOnly={fixedApi}
                placeholder={edit ? "Saved header" : "Authorization"}
                autoComplete="off"
                spellCheck={false}
                maxLength={40}
                aria-invalid={errors.header ? true : undefined}
              />
            </FieldBox>
          </WithError>
          <WithError error={errors.key} id={`${keyId}-err`}>
            <FieldBox id={keyId} label={isMcp && def?.mcpKeyLabel ? def.mcpKeyLabel : "API key (write-only)"} leading="api/lock-simple-field" invalid={Boolean(errors.key)}>
              <TextInput
                ref={keyRef}
                id={keyId}
                type={showKey ? "text" : "password"}
                value={key}
                onChange={(e) => {
                  setKey(e.target.value);
                  if (errors.key) setErrors((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== "key")));
                }}
                placeholder={edit ? `Saved ${edit.keyHint ?? "key"} · paste to replace` : `Paste your ${def?.name ?? (name.trim() || "API")} ${isMcp && def?.mcpKeyLabel ? "MCP key" : "API key"}`}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-1p-ignore
                data-lpignore="true"
                maxLength={520}
                aria-invalid={errors.key ? true : undefined}
                aria-describedby={errors.key ? `${keyId}-err` : undefined}
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? "Hide key" : "Show key"}
                aria-pressed={showKey}
                className="-m-1 flex shrink-0 cursor-pointer items-center justify-center rounded-full p-1 outline-none focus-visible:shadow-focus-ring"
              >
                <Icon name="eye" size={16} />
              </button>
            </FieldBox>
          </WithError>
        </div>

        {isMcp ? (
          <ToolRow
            id={toolId}
            listId={toolListId}
            tools={tools}
            tool={tool}
            open={toolsOpen}
            setOpen={setToolsOpen}
            onPick={(t) => {
              setTool(t);
              setToolsOpen(false);
            }}
            busy={busy}
            error={errors.tool}
            onDiscover={() => run("discover")}
          />
        ) : (
          <WithError error={errors.baseUrl}>
            <FieldBox id={urlId} label="Base URL" leading="api/link-simple" invalid={Boolean(errors.baseUrl)}>
              <TextInput
                id={urlId}
                value={baseUrlShown}
                onChange={(e) => setUrl(e.target.value)}
                readOnly={fixedApi}
                placeholder="https://api.example.com/v1"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                maxLength={300}
                aria-invalid={errors.baseUrl ? true : undefined}
              />
            </FieldBox>
          </WithError>
        )}

        {/* Used by */}
        <div className="flex w-full flex-col gap-0.5">
          <div className="flex w-full flex-wrap items-center gap-x-2">
            <h3 className="text-h3 text-primary">Used by</h3>
            {leadData ? <p className="text-caption text-tertiary">LinkedIn OS lists it in the Lead source menu.</p> : null}
          </div>
          <ul className="flex flex-col">
            {apps.map((a) => (
              <li key={a.slug} className="flex items-center gap-3 border-b border-line py-[5px]">
                <Icon name={a.icon} size={16} />
                <span className="min-w-0 flex-1 text-body text-primary">{a.name}</span>
                <Toggle
                  checked={usedBy.includes(a.slug)}
                  onChange={(on) => setUsedBy((u) => (on ? [...u, a.slug] : u.filter((s) => s !== a.slug)))}
                  label={`${a.name} can use ${label}`}
                  disabled={busy !== null}
                />
              </li>
            ))}
          </ul>
        </div>

        <div aria-live="polite" className="flex flex-col gap-2">
          <StatusNote
            busy={busy}
            test={test}
            problem={problem}
            isMcp={isMcp}
            label={label}
            host={hostOf(isMcp ? url || def?.mcpUrl || "" : baseUrlShown)}
            header={effectiveHeader}
            help={isMcp && !edit ? (def?.mcpHelp ?? null) : null}
            toolCount={tools?.length ?? 0}
          />
        </div>

        <div className="flex w-full flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy === "save"}>
            Cancel
          </Button>
          {edit && onDisconnect ? (
            <Button variant="ghost" onClick={onDisconnect} disabled={busy !== null}>
              Disconnect
            </Button>
          ) : null}
          <div aria-hidden className="min-w-0 flex-1" />
          {!isMcp ? (
            <Button variant="secondary" onClick={() => run("test")} disabled={busy !== null}>
              <Icon name={busy === "test" ? "api/arrows-clockwise" : "api/plugs-connected"} className={busy === "test" ? "motion-safe:animate-spin" : undefined} />
              {busy === "test" ? "Testing…" : "Test connection"}
            </Button>
          ) : null}
          <Button type="submit" variant="primary" disabled={!canSave} className="disabled:opacity-40">
            <Icon name="api/check-on-ink" />
            {busy === "save" ? "Testing…" : "Test and save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function hostOf(u: string) {
  try {
    return new URL(u.includes("://") ? u : `https://${u}`).host || "the server";
  } catch {
    return "the server";
  }
}

/** A field with its error line under it. */
function WithError({ error, id, className, children }: { error?: string; id?: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className ?? "w-full flex-1")}>
      {children}
      {error ? (
        <p id={id} className="text-caption text-danger-fg">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** "Tool for lead search" select (Figma LS06–LS09) + Discover tools / Rediscover / Discovering…. */
function ToolRow({
  id,
  listId,
  tools,
  tool,
  open,
  setOpen,
  onPick,
  busy,
  error,
  onDiscover,
}: {
  id: string;
  listId: string;
  tools: McpTool[] | null;
  tool: string;
  open: boolean;
  setOpen: (v: boolean) => void;
  onPick: (t: string) => void;
  busy: Busy;
  error?: string;
  onDiscover: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const discovering = busy === "discover";
  const enabled = Boolean(tools?.length) && busy === null;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (rootRef.current && !rootRef.current.contains(t) && !panelRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, setOpen]);

  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex w-full items-end gap-3">
        <div ref={rootRef} className="relative flex min-w-0 flex-1 flex-col gap-1.5">
          <label htmlFor={id} className={cn("w-fit text-label-sm whitespace-nowrap", enabled || tool ? "text-secondary" : "text-tertiary")}>
            Tool for lead search
          </label>
          <button
            id={id}
            type="button"
            disabled={!enabled}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            onClick={() => setOpen(!open)}
            className={cn(
              "flex w-full items-center gap-2 overflow-hidden rounded-sm border bg-surface px-3 py-2.5 text-left outline-none transition-[border-color,box-shadow] duration-150",
              open ? "border-accent shadow-focus-accent" : error ? "border-danger-fg" : "border-line-strong focus-visible:border-accent focus-visible:shadow-focus-accent",
              !enabled && "cursor-not-allowed border-line",
            )}
          >
            <Icon name="api/flow-arrow-field" size={16} className={!enabled ? "opacity-50" : undefined} />
            <span className={cn("h-5 min-w-0 flex-1 truncate text-body", tool && !discovering ? "text-primary" : "text-tertiary opacity-70")}>
              {tool && !discovering ? tool : discovering ? "Discovering tools…" : "Discover tools first"}
            </span>
            <Icon name="api/caret-down-sm" size={16} className={!enabled ? "opacity-50" : undefined} />
          </button>
          {open && tools ? (
            <FloatingPanel anchorRef={rootRef} panelRef={panelRef} placement="bottom-start" className="max-h-[260px] w-[364px] max-w-[calc(100vw-48px)] rounded-md p-1.5">
            <ul id={listId} role="listbox" aria-label="Tools on this MCP server" className="flex flex-col gap-0.5">
              {tools.map((t) => {
                const on = t.name === tool;
                return (
                  <li key={t.name} role="option" aria-selected={on}>
                    <button
                      type="button"
                      onClick={() => onPick(t.name)}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left outline-none hover:bg-subtle focus-visible:bg-subtle",
                        on && "bg-subtle",
                      )}
                    >
                      <Icon name={on ? "api/check-primary" : "api/flow-arrow"} size={16} />
                      <span className="min-w-0 flex-1 truncate text-label text-primary">{t.name}</span>
                      {t.description ? <span className="max-w-[55%] truncate text-caption text-tertiary">{t.description}</span> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
            </FloatingPanel>
          ) : null}
        </div>
        <Button variant="secondary" onClick={onDiscover} disabled={busy !== null}>
          <Icon name={discovering ? "api/arrows-clockwise" : "api/magnifying-glass-primary"} className={discovering ? "motion-safe:animate-spin" : undefined} />
          {discovering ? "Discovering…" : tools?.length ? "Rediscover" : "Discover tools"}
        </Button>
      </div>
      {error ? <p className="text-caption text-danger-fg">{error}</p> : null}
    </div>
  );
}

/** The one note under "Used by": lock note, help, testing / discovering, works / found, failed. */
function StatusNote({
  busy,
  test,
  problem,
  isMcp,
  label,
  host,
  header,
  help,
  toolCount,
}: {
  busy: Busy;
  test: { result: TestResult; kind: ConnectionType } | null;
  problem: string | null;
  isMcp: boolean;
  label: string;
  host: string;
  header: string;
  help: string | null;
  toolCount: number;
}) {
  if (problem)
    return (
      <p role="alert" className="text-caption text-danger-fg">
        {problem}
      </p>
    );
  if (busy === "test" || busy === "save")
    return (
      <Alert tone="info" title={`Testing ${label}…`}>
        {`${isMcp ? "Connecting to" : "Calling"} ${host} with the ${header} header.`}
      </Alert>
    );
  if (busy === "discover")
    return (
      <Alert tone="info" title={`Connecting to ${label} MCP…`}>
        Listing the tools this server offers.
      </Alert>
    );
  if (test) {
    const r = test.result;
    if (r.ok && test.kind === "mcp")
      return (
        <Alert tone="success" title={`${toolCount} ${toolCount === 1 ? "tool" : "tools"} found`}>
          Pick the one that returns leads. No tool was run.
        </Alert>
      );
    if (r.ok)
      return (
        <Alert tone="success" title="Connection works">
          {`${label} answered in ${formatMs(r.ms)}. Test and save to add it to Lead data.`}
        </Alert>
      );
    const unreachable = test.kind === "mcp" && ["timeout", "unreachable", "blocked", "bad_response", "server_error"].includes(r.code);
    return (
      <Alert tone="danger" title={unreachable ? "Couldn’t reach the MCP server" : `Couldn’t connect to ${label}`}>
        {r.message}
      </Alert>
    );
  }
  if (help)
    return (
      <Alert tone="info" title="Where to find these">
        {help}
      </Alert>
    );
  return (
    <div className="flex w-full items-center gap-2 rounded-sm bg-subtle px-3 py-2.5">
      <Icon name="api/lock-simple" size={16} />
      <p className="min-w-0 flex-1 text-caption text-secondary">
        Sent once over HTTPS and stored encrypted. After saving, only the last 4 characters are shown — to everyone, admins
        included.
      </p>
    </div>
  );
}
