"use client";

import { useActionState } from "react";
import { requestAccessAction, type FormState } from "@/app/actions/auth";
import { TextAreaField, TextField } from "@/components/ui/field";
import { TextLink } from "@/components/ui/text-link";
import { AuthForm, AuthHeading, AuthSwitch } from "./auth-form";
import { NoticeAlert } from "./notice-alert";
import { SubmitButton } from "./submit-button";
import { useFocusFirstError } from "./use-focus-first-error";

export function RequestAccessForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestAccessAction, undefined);
  const formRef = useFocusFirstError(state);
  const err = (k: string) => state?.fieldErrors?.[k]?.[0];
  const val = (k: string) => state?.values?.[k];

  return (
    <form ref={formRef} action={action} noValidate className="contents">
      <AuthForm>
        <AuthHeading
          title="Request access"
          subtitle="Tell us a little about you. A person on our team reviews every request."
        />
        <NoticeAlert notice={state?.notice} />
        <div className="flex w-full flex-col gap-4">
          <TextField label="Full name" name="fullName" autoComplete="name" required maxLength={80}
            defaultValue={val("fullName")} error={err("fullName")} />
          <TextField label="Work email" name="email" type="email" autoComplete="email" inputMode="email"
            autoCapitalize="none" spellCheck={false} required maxLength={254}
            defaultValue={val("email")} error={err("email")} />
          <TextField label="Password" name="password" type="password" autoComplete="new-password"
            placeholder="At least 10 characters" required minLength={10} maxLength={72}
            error={err("password")} />
          <TextField label="Company (optional)" name="company" autoComplete="organization" maxLength={120}
            defaultValue={val("company")} error={err("company")} />
          <TextAreaField label="How will you use Earning AI?" name="intendedUse"
            placeholder="Tell us which tools you need and what for" required maxLength={500}
            defaultValue={val("intendedUse")} error={err("intendedUse")} />
        </div>
        <SubmitButton pending={pending} pendingLabel="Sending request…">
          Send request
        </SubmitButton>
        <AuthSwitch>
          <span>Already approved?</span>
          <TextLink href="/login">Log in</TextLink>
        </AuthSwitch>
      </AuthForm>
    </form>
  );
}
