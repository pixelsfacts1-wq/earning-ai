"use client";

import { Button } from "@/components/ui/button";

/** Full-width primary submit button (Figma "Button/Log in", 400×40). */
export function SubmitButton({
  pending,
  children,
  pendingLabel,
}: {
  pending: boolean;
  children: React.ReactNode;
  pendingLabel: string;
}) {
  return (
    <Button type="submit" block disabled={pending} aria-busy={pending || undefined}>
      {pending ? pendingLabel : children}
    </Button>
  );
}
