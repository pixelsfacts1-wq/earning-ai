import type { Metadata } from "next";
import { AuthForm, AuthHeading } from "@/components/auth/auth-form";
import { ButtonLink } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";

export const metadata: Metadata = { title: "Check your email" };

export default function CheckEmailPage() {
  return (
    <AuthForm>
      <IconTile icon="envelope-simple" tone="lime" />
      <AuthHeading
        title="Check your email"
        subtitle="We sent you a confirmation link. Confirm your email and a person on our team will review your request."
      />
      <div className="flex flex-wrap items-start gap-2">
        <ButtonLink href="/">Back to home</ButtonLink>
        <ButtonLink href="/login" variant="ghost">
          Log in
        </ButtonLink>
      </div>
    </AuthForm>
  );
}
