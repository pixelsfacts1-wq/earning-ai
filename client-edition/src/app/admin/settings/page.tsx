import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { ChangePinForm, NewRecoveryCodeForm } from "@/components/auth/pin-settings";
import { requireAdmin } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "PIN & recovery" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="PIN & recovery" subtitle="Change your 6-digit PIN or get a new recovery code." />
      <Suspense fallback={<div aria-busy="true" className="flex-1" />}>
        <SettingsContent />
      </Suspense>
    </>
  );
}

// Pages render in parallel with their layout: this content is gated by its own requireAdmin().
async function SettingsContent() {
  await requireAdmin();
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ChangePinForm />
      <NewRecoveryCodeForm />
    </div>
  );
}
