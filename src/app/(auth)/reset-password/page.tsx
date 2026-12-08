import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm, AuthHeading } from "@/components/auth/auth-form";
import { NoticeAlert } from "@/components/auth/notice-alert";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { ButtonLink } from "@/components/ui/button";
import { getCurrentUser, hasRecentEmailLinkSession } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Set a new password" };

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <Suspense fallback={null}>
      <ResetPasswordGate searchParams={searchParams} />
    </Suspense>
  );
}

// Reachable only with the session created by a recovery (or first admin) email link.
async function ResetPasswordGate({ searchParams }: Pick<PageProps<"/reset-password">, "searchParams">) {
  const [user, fromEmailLink, { welcome }] = await Promise.all([
    getCurrentUser(),
    hasRecentEmailLinkSession(),
    searchParams,
  ]);
  if (!user || !fromEmailLink) {
    return (
      <AuthForm>
        <AuthHeading title="Set a new password" />
        <NoticeAlert notice="link_invalid" />
        <ButtonLink href="/forgot-password">Request a new link</ButtonLink>
      </AuthForm>
    );
  }
  return <ResetPasswordForm welcomeAdmin={welcome === "admin" && user.profile.role === "admin"} />;
}
