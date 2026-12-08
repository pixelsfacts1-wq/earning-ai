import type { Metadata } from "next";
import { Suspense } from "react";
import { OwnerGate } from "@/components/auth/owner-gate";
import { RecoverPinForm } from "@/components/auth/pin-forms";

export const metadata: Metadata = { title: "Reset PIN" };

export default function ForgotPinPage() {
  return (
    <>
      <Suspense fallback={null}>
        <OwnerGate need="owner" />
      </Suspense>
      <RecoverPinForm />
    </>
  );
}
