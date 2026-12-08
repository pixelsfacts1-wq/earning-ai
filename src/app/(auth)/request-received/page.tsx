import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AuthForm, AuthHeading } from "@/components/auth/auth-form";
import { ButtonLink } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";

export const metadata: Metadata = { title: "Request received" };

const BODY =
  "Every request is reviewed by a person on our team. You will be able to log in as soon as yours is approved.";

export default function RequestReceivedPage() {
  return (
    <AuthForm>
      <IconTile icon="check-circle" tone="lime" />
      <Suspense fallback={<AuthHeading title="Request received" subtitle={`Thanks. ${BODY}`} />}>
        <PersonalHeading />
      </Suspense>
      <div className="flex flex-wrap items-start gap-2">
        <ButtonLink href="/">Back to home</ButtonLink>
        <ButtonLink href="/login" variant="ghost">
          Log in
        </ButtonLink>
      </div>
    </AuthForm>
  );
}

// First name comes from a short-lived HttpOnly cookie set by /auth/confirm (never the URL).
async function PersonalHeading() {
  const name = (await cookies()).get("ea_welcome")?.value?.trim();
  return <AuthHeading title="Request received" subtitle={`Thanks${name ? `, ${name}` : ""}. ${BODY}`} />;
}
