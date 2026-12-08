"use client";

import { useActionState, useEffect, useState } from "react";
import {
  pinLoginAction,
  recoverPinAction,
  setupPinAction,
  type FormState,
} from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { TextLink } from "@/components/ui/text-link";
import { AUTH_NOTICES } from "@/lib/auth/notices";
import { AuthForm, AuthHeading, AuthSwitch } from "./auth-form";
import { LOGIN_FORM_ID } from "./login-form-id";
import { SubmitButton } from "./submit-button";
import { useFocusFirstError } from "./use-focus-first-error";

/** Form-level message for an action result (adds the minutes left to a lockout). */
export function StateNotice({ state }: { state: FormState }) {
  if (!state?.notice) return null;
  const n = AUTH_NOTICES[state.notice];
  const message =
    state.notice === "locked" && state.lockedFor
      ? `Too many wrong attempts. Try again in ${state.lockedFor} minute${state.lockedFor === 1 ? "" : "s"}, or reset your PIN.`
      : n.message;
  return (
    <Alert tone={n.tone} title={n.title}>
      {message}
    </Alert>
  );
}

/** A masked 6-digit field with a number keypad on phones. */
export function PinField({
  label,
  name,
  error,
  hint,
  autoFocus,
}: {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  autoFocus?: boolean;
}) {
  return (
    <TextField
      label={label}
      name={name}
      type="password"
      inputMode="numeric"
      pattern="[0-9]{6}"
      maxLength={6}
      minLength={6}
      autoComplete="off"
      required
      autoFocus={autoFocus}
      error={error}
      hint={hint}
    />
  );
}

/** Shows a new recovery code once, with copy and an "I saved it" step before continuing. */
export function RecoveryCodePanel({ code, title, subtitle }: { code: string; title: string; subtitle: string }) {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <AuthForm>
      <AuthHeading title={title} subtitle={subtitle} />
      <div className="flex w-full flex-col gap-3 rounded-md bg-subtle p-4">
        <p className="text-label-sm text-secondary">Your recovery code</p>
        <p data-testid="recovery-code" className="select-all break-all font-mono text-[22px] leading-8 tracking-[0.08em] text-primary">
          {code}
        </p>
        <div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void navigator.clipboard?.writeText(code).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied" : "Copy code"}
          </Button>
        </div>
      </div>
      <Alert tone="warning" title="Save it somewhere safe">
        This code is shown only once. If you forget your PIN, it is the way back in. Using it gives you a new code.
      </Alert>
      <label className="flex cursor-pointer items-center gap-2 text-body text-primary">
        <input type="checkbox" className="size-4 accent-[var(--color-ink)]" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        I have saved my recovery code
      </label>
      {saved ? (
        <ButtonLink href="/app" block>
          Continue to Earning AI
        </ButtonLink>
      ) : (
        <Button block disabled>
          Continue to Earning AI
        </Button>
      )}
    </AuthForm>
  );
}

// ---------------------------------------------------------------------------
// /login
// ---------------------------------------------------------------------------
export function PinLoginForm({ urlNotice, nextField }: { urlNotice?: React.ReactNode; nextField?: React.ReactNode }) {
  const [state, action, pending] = useActionState<FormState, FormData>(pinLoginAction, undefined);
  const formRef = useFocusFirstError(state);
  const redirectTo = state?.redirectTo;

  // Single login resumes at /sso/authorize, which redirects to the tool: a full-page navigation.
  useEffect(() => {
    if (redirectTo?.startsWith("/sso/authorize?")) window.location.assign(redirectTo);
  }, [redirectTo]);

  return (
    <form ref={formRef} id={LOGIN_FORM_ID} action={action} noValidate className="contents">
      {nextField}
      <AuthForm>
        <AuthHeading title="Enter your PIN" subtitle="Type your 6-digit PIN to open Earning AI." />
        {state ? <StateNotice state={state} /> : urlNotice}
        <PinField label="6-digit PIN" name="pin" autoFocus error={state?.fieldErrors?.pin?.[0]} />
        <SubmitButton pending={pending || !!redirectTo} pendingLabel="Checking…">
          Unlock
        </SubmitButton>
        <AuthSwitch>
          <span>Forgot your PIN?</span>
          <TextLink href="/forgot-pin">Reset it</TextLink>
        </AuthSwitch>
      </AuthForm>
    </form>
  );
}

// ---------------------------------------------------------------------------
// /setup (first visit)
// ---------------------------------------------------------------------------
export function SetupPinForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(setupPinAction, undefined);
  const formRef = useFocusFirstError(state);

  if (state?.recoveryCode) {
    return (
      <RecoveryCodePanel
        code={state.recoveryCode}
        title="Your PIN is set"
        subtitle="One last step: keep this recovery code in case you forget your PIN."
      />
    );
  }

  return (
    <form ref={formRef} action={action} noValidate className="contents">
      <AuthForm>
        <AuthHeading
          title="Set your 6-digit PIN"
          subtitle="Welcome to Earning AI. Choose a PIN you will use every time you open it."
        />
        <StateNotice state={state} />
        {state?.notice === "already_set" ? (
          <ButtonLink href="/login" block>
            Go to PIN login
          </ButtonLink>
        ) : null}
        <div className="flex w-full flex-col gap-4">
          <PinField label="New 6-digit PIN" name="pin" autoFocus error={state?.fieldErrors?.pin?.[0]} />
          <PinField label="Type the PIN again" name="confirmPin" error={state?.fieldErrors?.confirmPin?.[0]} />
          <TextField
            label="Owner key"
            name="ownerKey"
            type="password"
            autoComplete="off"
            required
            maxLength={200}
            hint="Given to you by whoever set up this site (OWNER_RESET_KEY). Needed once, so no one else can claim it."
            error={state?.fieldErrors?.ownerKey?.[0]}
          />
        </div>
        <SubmitButton pending={pending} pendingLabel="Saving PIN…">
          Set PIN and continue
        </SubmitButton>
      </AuthForm>
    </form>
  );
}

// ---------------------------------------------------------------------------
// /forgot-pin
// ---------------------------------------------------------------------------
export function RecoverPinForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(recoverPinAction, undefined);
  const formRef = useFocusFirstError(state);

  if (state?.recoveryCode) {
    return (
      <RecoveryCodePanel
        code={state.recoveryCode}
        title="Your new PIN is set"
        subtitle="Your old recovery code no longer works. Save this new one."
      />
    );
  }

  return (
    <form ref={formRef} action={action} noValidate className="contents">
      <AuthForm>
        <AuthHeading
          title="Reset your PIN"
          subtitle="Enter the recovery code you saved when you set your PIN, then choose a new PIN."
        />
        <StateNotice state={state} />
        <div className="flex w-full flex-col gap-4">
          <TextField
            label="Recovery code"
            name="code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            maxLength={200}
            placeholder="XXXX-XXXX-XXXX"
            hint="Lost it? The owner key from whoever set up this site also works here."
            error={state?.fieldErrors?.code?.[0]}
          />
          <PinField label="New 6-digit PIN" name="pin" error={state?.fieldErrors?.pin?.[0]} />
          <PinField label="Type the new PIN again" name="confirmPin" error={state?.fieldErrors?.confirmPin?.[0]} />
        </div>
        <SubmitButton pending={pending} pendingLabel="Resetting…">
          Reset PIN
        </SubmitButton>
        <AuthSwitch>
          <span>Remembered it?</span>
          <TextLink href="/login">Enter PIN</TextLink>
        </AuthSwitch>
      </AuthForm>
    </form>
  );
}
