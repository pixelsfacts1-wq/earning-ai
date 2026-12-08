"use client";

import { useId, useRef, useState, useTransition } from "react";
import {
  saveIntegrationAction,
  testIntegrationAction,
  type TestResult,
} from "@/app/admin/integrations/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";
import { relativeTime, shortDate } from "@/lib/format-time";
import {
  APPS,
  CATEGORY_INFO,
  PROVIDERS,
  formatMs,
  type AppSlug,
} from "@/lib/integrations/catalog";
import { keyShapeProblem } from "@/lib/integrations/key-check";
import type { AdminIntegrationView } from "@/lib/integrations/store";
import { FieldBox, TextInput, Toggle } from "./form";
import { ACTION_ERRORS } from "./messages";
import { CloseButton, Drawer } from "./modal";
import { IntegrationBadge, ProviderLogo, statusBadge } from "./parts";

function normalizeUrl(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`;
}

function sameSet(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((x) => b.includes(x));
}

function lowerRel(s: string) {
  return s === "Just now" ? "just now" : s === "Yesterday" ? "yesterday" : s;
}

/**
 * Figma "Provider panel" frames (69:2241 connected, 70:2648 test passed, 70:3189 test failed,
 * 70:3746 connect). One drawer for connecting, replacing a key, settings and tests.
 */
export function ProviderDrawer({
  item,
  now,
  onClose,
  onDisconnect,
  onSaved,
}: {
  item: AdminIntegrationView;
  now: number;
  onClose: () => void;
  onDisconnect: () => void;
  onSaved: (message: { title: string; body: string }) => void;
}) {
  const titleId = useId();
  const keyId = useId();
  const modelId = useId();
  const urlId = useId();
  const listId = useId();
  const keyRef = useRef<HTMLInputElement>(null);

  const def = item.provider === "custom" ? null : PROVIDERS[item.provider];
  const isAi = item.category === "ai_models";
  const connected = item.connected;
  const initialModel = item.defaultModel ?? (isAi ? (def?.models?.[0] ?? "") : "");
  const initialUrl = item.baseUrl ?? "";

  const [replacing, setReplacing] = useState(!connected);
  const [keyValue, setKeyValue] = useState("");
  const [model, setModel] = useState(initialModel);
  const [url, setUrl] = useState(initialUrl);
  const [usedBy, setUsedBy] = useState<AppSlug[]>(item.usedBy);
  const [test, setTest] = useState<{ result: TestResult; at: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  /** The typed key is hidden (password field) unless the admin asks to see it. */
  const [showKey, setShowKey] = useState(false);
  // Wrong provider's key, or a new key pasted after an old one: caught before any test is sent.
  const shapeProblem = replacing && item.provider !== "custom" ? keyShapeProblem(item.provider, keyValue) : null;
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [, startTransition] = useTransition();

  const dirty =
    keyValue.trim() !== "" ||
    (isAi && model.trim() !== initialModel) ||
    normalizeUrl(url) !== (item.baseUrl ?? null) ||
    !sameSet(usedBy, item.usedBy);

  const keySourceShort = def ? def.keySource.split(" → ")[0] : item.name;

  function payloadBase() {
    return {
      target: item.target,
      key: replacing ? keyValue.trim() : "",
      baseUrl: url.trim(),
    };
  }

  function runTest() {
    setProblem(null);
    setKeyError(null);
    if (!connected && !keyValue.trim()) {
      setKeyError("Paste a key first.");
      keyRef.current?.focus();
      return;
    }
    if (shapeProblem) {
      setKeyError(shapeProblem);
      keyRef.current?.focus();
      return;
    }
    setBusy("test");
    startTransition(async () => {
      try {
        const res = await testIntegrationAction(payloadBase());
        if (res.ok) {
          setTest({ result: res.test, at: Date.now() });
          if (!res.test.ok && res.test.fieldMessage) setKeyError(res.test.fieldMessage);
        } else {
          if (res.fieldErrors?.key) setKeyError(res.fieldErrors.key);
          else setProblem(ACTION_ERRORS[res.error]);
          if (res.error === "key_for_new_url") askForKey();
        }
      } catch {
        setProblem(ACTION_ERRORS.failed);
      } finally {
        setBusy(null);
      }
    });
  }

  function askForKey() {
    setReplacing(true);
    requestAnimationFrame(() => keyRef.current?.focus());
  }

  function save() {
    setProblem(null);
    setKeyError(null);
    if (!connected && !keyValue.trim()) {
      setKeyError("Paste a key first.");
      keyRef.current?.focus();
      return;
    }
    if (shapeProblem) {
      setKeyError(shapeProblem);
      keyRef.current?.focus();
      return;
    }
    setBusy("save");
    startTransition(async () => {
      try {
        const res = await saveIntegrationAction({
          ...payloadBase(),
          defaultModel: isAi ? model.trim() : "",
          usedBy,
        });
        if (res.ok) {
          onSaved({
            title: connected ? `${res.name} saved` : `${res.name} connected`,
            body: keyValue.trim()
              ? "The key passed its test and is stored encrypted. Only its last 4 characters are shown from now on."
              : "Your changes are saved.",
          });
          return;
        }
        if (res.test) {
          setTest({ result: res.test, at: Date.now() });
          if (!res.test.ok && res.test.fieldMessage) setKeyError(res.test.fieldMessage);
        }
        if (res.fieldErrors?.key) setKeyError(res.fieldErrors.key);
        if (res.error === "key_for_new_url") askForKey();
        setProblem(
          res.error === "test_failed"
            ? ACTION_ERRORS.test_failed
            : res.fieldErrors?.baseUrl || res.fieldErrors?.defaultModel || ACTION_ERRORS[res.error],
        );
      } catch {
        setProblem(ACTION_ERRORS.failed);
      } finally {
        setBusy(null);
      }
    });
  }

  // ---- status line ---------------------------------------------------------------------
  const badge = test
    ? test.result.ok
      ? statusBadge("connected", null, "admin")
      : statusBadge("error", test.result.code, "admin")
    : statusBadge(item.status, item.lastErrorCode, "admin");
  const saved = item.savedAt ? `Saved ${shortDate(item.savedAt, now)}${item.savedByName ? ` by ${item.savedByName}` : ""}` : null;
  let statusMeta: string;
  if (!connected && !test) statusMeta = `Paste a key from ${keySourceShort} to connect`;
  else if (test)
    statusMeta = [saved, test.result.ok ? `tested just now${test.result.ms != null ? `, ${formatMs(test.result.ms)}` : ""}` : "test failed just now"]
      .filter(Boolean)
      .join(" · ");
  else if (item.status === "error")
    statusMeta = [saved, item.lastTestedAt ? `test failed ${lowerRel(relativeTime(item.lastTestedAt, now))}` : null]
      .filter(Boolean)
      .join(" · ");
  else
    statusMeta = [
      saved,
      item.lastTestedAt
        ? `last test ${lowerRel(relativeTime(item.lastTestedAt, now))}${item.lastTestMs != null ? `, ${formatMs(item.lastTestMs)}` : ""}`
        : null,
    ]
      .filter(Boolean)
      .join(" · ");

  // ---- key field -----------------------------------------------------------------------
  const savedFieldError =
    !test && item.status === "error"
      ? item.lastErrorCode === "unauthorized"
        ? `${item.name} says this key is invalid or was revoked.`
        : item.lastErrorCode === "forbidden"
          ? `${item.name} says this key doesn't have access.`
          : null
      : null;
  // The saved key's last error stops applying once a new key is typed.
  const fieldError = keyError ?? shapeProblem ?? (replacing && keyValue.trim() ? null : savedFieldError);
  const masked = item.keyHint ? item.keyHint.replace("…", "••••••••••••") : "••••••••••••";
  const keyHelp = !connected
    ? `Get one in ${def ? def.keySource : "your provider's dashboard"}. After you save, only the last 4 characters are shown.`
    : replacing
      ? "Paste the new key. It replaces the saved one when you save, after a passing test."
      : "Write-only. The full key is never shown again — replace it if it changes.";

  // ---- test result ---------------------------------------------------------------------
  let testArea: React.ReactNode;
  if (test) {
    testArea = test.result.ok ? (
      <Alert tone="success" title="Connection works">
        {`${item.name} accepted the key in ${formatMs(test.result.ms)}.${test.result.note ? ` ${test.result.note}` : ""}${dirty ? " Save to apply your changes." : ""}`}
      </Alert>
    ) : (
      <Alert tone="danger" title={`Couldn’t connect to ${item.name}`}>
        {test.result.message}
      </Alert>
    );
  } else if (item.status === "error") {
    testArea = (
      <Alert tone="danger" title={`Couldn’t connect to ${item.name}`}>
        {item.lastError ?? "The last connection test failed. Test it again."}
      </Alert>
    );
  } else if (connected && item.lastTestedAt) {
    testArea = (
      <p className="text-caption text-tertiary">
        Last test passed {lowerRel(relativeTime(item.lastTestedAt, now))}
        {item.lastTestMs != null ? ` · ${item.name} answered in ${formatMs(item.lastTestMs)}` : ""}
      </p>
    );
  } else {
    testArea = <p className="text-caption text-tertiary">Not tested yet. Test the key before you connect.</p>;
  }

  const usedByHelp = isAi
    ? "Choose which tools can use this key. A tool that’s switched off uses your next connected AI model."
    : "Choose which tools can use this key.";

  return (
    <Drawer labelledBy={titleId} onClose={onClose}>
      {/* Header */}
      <div className="flex w-full shrink-0 items-center gap-3">
        <ProviderLogo initials={item.initials} tone={item.tone} size={40} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 id={titleId} className="truncate text-h2 text-primary">
            {item.name}
          </h2>
          <p className="truncate text-caption text-tertiary">
            {CATEGORY_INFO[item.category].label} · {item.tagline}
          </p>
        </div>
        <CloseButton onClick={onClose} tone="plain" />
      </div>

      {/* Status line */}
      <div className="flex w-full shrink-0 items-center gap-2" role="status">
        <IntegrationBadge kind={badge.kind}>{badge.label}</IntegrationBadge>
        <p className="min-w-0 flex-1 text-caption text-tertiary">{statusMeta}</p>
      </div>

      <div aria-hidden className="h-px w-full shrink-0 bg-line" />

      {/* Connection */}
      <div className="flex w-full shrink-0 flex-col gap-3">
        <div className="flex w-full items-end gap-2">
          <FieldBox id={keyId} label="API key" leading="api/lock-simple-field" invalid={Boolean(fieldError)}>
            {replacing ? (
              <TextInput
                ref={keyRef}
                id={keyId}
                type={showKey ? "text" : "password"}
                value={keyValue}
                onChange={(e) => {
                  setKeyValue(e.target.value);
                  setKeyError(null);
                  setTest(null);
                }}
                placeholder="Paste your API key"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-1p-ignore
                data-lpignore="true"
                maxLength={500}
                aria-invalid={fieldError ? true : undefined}
                aria-describedby={`${keyId}-help`}
                data-autofocus={!connected ? true : undefined}
              />
            ) : null}
            {replacing && keyValue ? (
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-pressed={showKey}
                aria-controls={keyId}
                aria-label={showKey ? "Hide key" : "Show key"}
                // Same control as the password fields on the sign-in pages (components/ui/field.tsx).
                className={cn(
                  "-m-1 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-xs outline-none transition-opacity focus-visible:shadow-focus-ring",
                  showKey ? "opacity-100" : "opacity-100 hover:opacity-70",
                )}
              >
                <Icon name="eye" size={16} className={showKey ? "opacity-50" : undefined} />
              </button>
            ) : null}
            {replacing ? null : (
              <input
                id={keyId}
                readOnly
                value={masked}
                aria-describedby={`${keyId}-help`}
                aria-label={`Saved key, ending ${item.keyHint?.slice(-4) ?? ""}`}
                className="h-5 min-w-0 flex-1 truncate bg-transparent text-body text-primary outline-none"
              />
            )}
          </FieldBox>
          {connected ? (
            <Button
              variant="secondary"
              onClick={() => {
                if (replacing) {
                  setReplacing(false);
                  setKeyValue("");
                  setKeyError(null);
                } else {
                  setReplacing(true);
                  setTest(null);
                  requestAnimationFrame(() => keyRef.current?.focus());
                }
              }}
            >
              {replacing ? "Keep saved key" : "Replace key"}
            </Button>
          ) : null}
        </div>
        <p id={`${keyId}-help`} className={cn("text-caption", fieldError ? "text-danger-fg" : "text-tertiary")}>
          {fieldError ?? keyHelp}
        </p>

        <div className="flex w-full items-start gap-3 max-sm:flex-col">
          {isAi ? (
            <FieldBox id={modelId} label="Default model" trailing="api/caret-down-sm" className="max-sm:w-full">
              <TextInput
                id={modelId}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                list={listId}
                placeholder={def?.models?.[0] ?? "model-id"}
                autoComplete="off"
                spellCheck={false}
                maxLength={100}
              />
              <datalist id={listId}>
                {(def?.models ?? []).map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </FieldBox>
          ) : null}
          <FieldBox
            id={urlId}
            label={item.provider === "custom" ? "Base URL" : "Base URL (optional)"}
            leading="api/link-simple"
            className="max-sm:w-full"
          >
            <TextInput
              id={urlId}
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setTest(null);
              }}
              placeholder={def?.defaultBaseUrl ?? "https://api.example.com"}
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              maxLength={300}
            />
          </FieldBox>
        </div>
      </div>

      <div aria-hidden className="h-px w-full shrink-0 bg-line" />

      {/* Used by */}
      <fieldset className="flex w-full shrink-0 flex-col gap-1">
        <legend className="contents">
          <span className="text-h3 text-primary">Used by</span>
        </legend>
        <p className="text-caption text-tertiary">{usedByHelp}</p>
        <ul className="flex w-full flex-col pt-1">
          {APPS.map((app) => {
            const on = usedBy.includes(app.slug);
            return (
              <li key={app.slug} className="flex w-full items-center gap-3 border-b border-line py-1.5">
                <Icon name={app.icon} />
                <span className="min-w-0 flex-1 text-body text-primary">{app.name}</span>
                <Toggle
                  checked={on}
                  label={`${app.name} can use ${item.name}`}
                  onChange={(next) =>
                    setUsedBy((cur) => (next ? [...cur, app.slug] : cur.filter((s) => s !== app.slug)))
                  }
                />
              </li>
            );
          })}
        </ul>
      </fieldset>

      {/* Test result */}
      <div className="flex w-full shrink-0 flex-col" aria-live="polite">
        {testArea}
        {problem ? (
          <p role="alert" className="pt-2 text-caption text-danger-fg">
            {problem}
          </p>
        ) : null}
      </div>

      <div aria-hidden className="min-h-0 flex-1" />

      {/* Footer */}
      <div className="flex w-full shrink-0 flex-wrap items-center gap-2 border-t border-line pt-4 sm:min-h-[117px]">
        {connected ? (
          <Button variant="danger-ghost" onClick={onDisconnect} disabled={busy !== null}>
            <Icon name="api/trash-danger" />
            Disconnect
          </Button>
        ) : null}
        <div aria-hidden className="min-w-0 flex-1" />
        <Button variant="secondary" onClick={runTest} disabled={busy !== null}>
          <Icon name="api/plugs-connected" />
          {busy === "test" ? "Testing…" : "Test connection"}
        </Button>
        <Button variant="primary" onClick={save} disabled={busy !== null || (connected && !dirty)}>
          {busy === "save" ? (keyValue.trim() || normalizeUrl(url) !== (item.baseUrl ?? null) ? "Testing…" : "Saving…") : connected ? "Save" : "Save and connect"}
        </Button>
      </div>
    </Drawer>
  );
}
