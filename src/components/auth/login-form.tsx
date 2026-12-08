"use client";

import { useActionState, useEffect } from "react";
import { loginAction, type FormState } from "@/app/actions/auth";
import { TextField } from "@/components/ui/field";
import { TextLink } from "@/components/ui/text-link";
import { AuthForm, AuthHeading, AuthSwitch } from "./auth-form";
import { LOGIN_FORM_ID } from "./login-form-id";
import { NoticeAlert } from "./notice-alert";
import { SubmitButton } from "./submit-button";
import { useFocusFirstError } from "./use-focus-first-error";

/**
 * `urlNotice` is a server-rendered slot (the ?notice= alert, streamed behind Suspense), so
 * the form itself stays in the static shell and never remounts while someone is typing.
 */
export function LoginForm({ urlNotice, nextField }: { urlNotice?: React.ReactNode; nextField?: React.ReactNode }) {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, undefined);
  const formRef = useFocusFirstError(state);
  const redirectTo = state?.redirectTo;

  // Single login resumes at /sso/authorize, which redirects to the tool: a full-page navigation.
  // The server only ever returns a same-origin /sso/authorize path here (safeNext).
  useEffect(() => {
    if (redirectTo?.startsWith("/sso/authorize?")) window.location.assign(redirectTo);
  }, [redirectTo]);

  return (
    <form ref={formRef} id={LOGIN_FORM_ID} action={action} noValidate className="contents">
      {nextField}
      <AuthForm>
        <AuthHeading title="Log in" subtitle="Welcome back. Use the email you requested access with." />
        {state ? <NoticeAlert notice={state.notice} /> : urlNotice}
        <div className="flex w-full flex-col gap-4">
          <TextField
            label="Work email"
            name="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={254}
            defaultValue={state?.values?.email}
            error={state?.fieldErrors?.email?.[0]}
          />
          <TextField
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={200}
            error={state?.fieldErrors?.password?.[0]}
          />
        </div>
        <SubmitButton pending={pending || !!redirectTo} pendingLabel="Logging in…">
          Log in
        </SubmitButton>
        <div className="flex w-full flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <AuthSwitch>
            <span>No account yet?</span>
            <TextLink href="/request-access">Request access</TextLink>
          </AuthSwitch>
          <TextLink href="/forgot-password">Forgot password?</TextLink>
        </div>
      </AuthForm>
    </form>
  );
}
