"use client";

import { useActionState } from "react";
import { forgotPasswordAction, type FormState } from "@/app/actions/auth";
import { TextField } from "@/components/ui/field";
import { TextLink } from "@/components/ui/text-link";
import { AuthForm, AuthHeading, AuthSwitch } from "./auth-form";
import { NoticeAlert } from "./notice-alert";
import { SubmitButton } from "./submit-button";
import { useFocusFirstError } from "./use-focus-first-error";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(forgotPasswordAction, undefined);
  const formRef = useFocusFirstError(state);
  return (
    <form ref={formRef} action={action} noValidate className="contents">
      <AuthForm>
        <AuthHeading
          title="Reset your password"
          subtitle="Enter the email you requested access with and we will send you a reset link."
        />
        <NoticeAlert notice={state?.notice} />
        <TextField label="Work email" name="email" type="email" autoComplete="email" inputMode="email"
          autoCapitalize="none" spellCheck={false} required maxLength={254}
          defaultValue={state?.values?.email} error={state?.fieldErrors?.email?.[0]} />
        <SubmitButton pending={pending} pendingLabel="Sending link…">
          Send reset link
        </SubmitButton>
        <AuthSwitch>
          <span>Remembered it?</span>
          <TextLink href="/login">Log in</TextLink>
        </AuthSwitch>
      </AuthForm>
    </form>
  );
}
