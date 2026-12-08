import type { Metadata } from "next";
import { AuthForm, AuthHeading } from "@/components/auth/auth-form";
import { ButtonLink } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";

export const metadata: Metadata = { title: "Check your email" };

export default function ResetLinkSentPage() {
  return (
    <AuthForm>
      <IconTile icon="envelope-simple" tone="lime" />
      <AuthHeading
        title="Check your email"
        subtitle="If an account exists for that email, we have sent a link to reset your password. The link expires in one hour."
      />
      <ButtonLink href="/login">Back to log in</ButtonLink>
    </AuthForm>
  );
}
