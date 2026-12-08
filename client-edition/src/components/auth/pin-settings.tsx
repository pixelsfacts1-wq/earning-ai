"use client";

import { useActionState } from "react";
import { changePinAction, newRecoveryCodeAction, type FormState } from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PinField, StateNotice } from "./pin-forms";
import { useFocusFirstError } from "./use-focus-first-error";

function Section({ id, title, text, children }: { id: string; title: string; text: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-lg bg-surface p-6 max-sm:p-5">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-h2 text-primary">
          {title}
        </h2>
        <p className="max-w-readable text-body text-secondary">{text}</p>
      </div>
      {children}
    </section>
  );
}

function NewCode({ code }: { code: string }) {
  return (
    <div className="flex max-w-[400px] flex-col gap-2 rounded-md bg-subtle p-4">
      <p className="text-label-sm text-secondary">Your new recovery code (shown once)</p>
      <p data-testid="recovery-code" className="select-all break-all font-mono text-[20px] leading-7 tracking-[0.08em] text-primary">
        {code}
      </p>
      <p className="text-body-sm text-secondary">Save it somewhere safe. The old code no longer works.</p>
    </div>
  );
}

export function ChangePinForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(changePinAction, undefined);
  const formRef = useFocusFirstError(state);
  return (
    <Section id="change-pin" title="Change PIN" text="Other devices and tools are logged out when the PIN changes.">
      <form ref={formRef} action={action} noValidate className="flex max-w-[400px] flex-col gap-4">
        <StateNotice state={state} />
        {state?.done ? <Alert tone="success" title="PIN changed">Use your new PIN from now on.</Alert> : null}
        <PinField label="Current PIN" name="currentPin" error={state?.fieldErrors?.currentPin?.[0]} />
        <PinField label="New 6-digit PIN" name="pin" error={state?.fieldErrors?.pin?.[0]} />
        <PinField label="Type the new PIN again" name="confirmPin" error={state?.fieldErrors?.confirmPin?.[0]} />
        <div>
          <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
            {pending ? "Saving…" : "Change PIN"}
          </Button>
        </div>
      </form>
      {state?.recoveryCode ? <NewCode code={state.recoveryCode} /> : null}
    </Section>
  );
}

export function NewRecoveryCodeForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(newRecoveryCodeAction, undefined);
  const formRef = useFocusFirstError(state);
  return (
    <Section
      id="recovery-code"
      title="Recovery code"
      text="Lost your recovery code? Make a new one. It lets you reset the PIN if you forget it."
    >
      <form ref={formRef} action={action} noValidate className="flex max-w-[400px] flex-col gap-4">
        <StateNotice state={state} />
        <PinField label="Current PIN" name="currentPin" error={state?.fieldErrors?.currentPin?.[0]} />
        <div>
          <Button type="submit" variant="secondary" disabled={pending} aria-busy={pending || undefined}>
            {pending ? "Creating…" : "Get a new recovery code"}
          </Button>
        </div>
      </form>
      {state?.recoveryCode ? <NewCode code={state.recoveryCode} /> : null}
    </Section>
  );
}
