"use client";

import { useActionState } from "react";
import { resetPasswordAction, type FormState } from "@/app/actions/auth";
import { TextField } from "@/components/ui/field";
import { AuthForm, AuthHeading } from "./auth-form";
import { NoticeAlert } from "./notice-alert";
import { SubmitButton } from "./submit-button";
import { useFocusFirstError } from "./use-focus-first-error";

export function ResetPasswordForm({ welcomeAdmin = false }: { welcomeAdmin?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(resetPasswordAction, undefined);
  const formRef = useFocusFirstError(state);
  return (
    <form ref={formRef} action={action} noValidate className="contents">
      <AuthForm>
        <AuthHeading
          title={welcomeAdmin ? "Set your admin password" : "Set a new password"}
          subtitle={
            welcomeAdmin
              ? "Your email is confirmed. Choose a password with at least 10 characters to finish setting up your admin account."
              : "Choose a password with at least 10 characters."
          }
        />
        <NoticeAlert notice={state?.notice} />
        <div className="flex w-full flex-col gap-4">
          <TextField label="New password" name="password" type="password" autoComplete="new-password"
            required minLength={10} maxLength={72} error={state?.fieldErrors?.password?.[0]} />
          <TextField label="Confirm new password" name="confirmPassword" type="password"
            autoComplete="new-password" required maxLength={72}
            error={state?.fieldErrors?.confirmPassword?.[0]} />
        </div>
        <SubmitButton pending={pending} pendingLabel="Updating password…">
          Update password
        </SubmitButton>
      </AuthForm>
    </form>
  );
}
