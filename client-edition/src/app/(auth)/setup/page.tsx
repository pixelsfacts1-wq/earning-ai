import type { Metadata } from "next";
import { Suspense } from "react";
import { OwnerGate } from "@/components/auth/owner-gate";
import { SetupPinForm } from "@/components/auth/pin-forms";

export const metadata: Metadata = { title: "Set your PIN" };

/** First visit on a new deployment: the owner chooses the 6-digit PIN. */
export default function SetupPage() {
  return (
    <>
      <Suspense fallback={null}>
        <OwnerGate need="no-owner" />
      </Suspense>
      <SetupPinForm />
    </>
  );
}
