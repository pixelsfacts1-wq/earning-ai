import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm, AuthHeading } from "@/components/auth/auth-form";
import { LogoutButton } from "@/components/session/logout-button";
import { ButtonLink } from "@/components/ui/button";
import { requireApproved } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Log out" };

/**
 * /logout: confirmation when /sso/logout arrives without a valid sign-out ticket (e.g. an old or
 * shared link). Logging out is a POST server action, never a GET, so links cannot sign anyone out.
 * Not in Figma; built from the auth screens' pieces.
 */
export default function LogoutPage() {
  return (
    <AuthForm>
      <AuthHeading title="Log out?" subtitle="This logs you out of Earning AI and every tool you opened with it." />
      <Suspense fallback={null}>
        <Actions />
      </Suspense>
    </AuthForm>
  );
}

async function Actions() {
  await requireApproved();
  return (
    <div className="flex flex-wrap items-start gap-2">
      <LogoutButton variant="primary" />
      <ButtonLink href="/app" variant="ghost">
        Stay logged in
      </ButtonLink>
    </div>
  );
}
