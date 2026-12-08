import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { findOwner } from "@/lib/auth/pin";

/**
 * Sends visitors to the right first screen: /setup until a PIN exists, /login afterwards.
 * A signed-in owner may stay on /setup (the form then only answers "already set"). Renders nothing. Streams behind Suspense so the form stays in the static shell.
 */
export async function OwnerGate({ need }: { need: "owner" | "no-owner" }) {
  await connection();
  let hasOwner: boolean;
  try {
    hasOwner = Boolean(await findOwner());
  } catch (err) {
    console.error("[pin]", err instanceof Error ? err.message : "Could not check the owner account");
    return null;
  }
  if (need === "owner" && !hasOwner) redirect("/setup");
  // The owner who has just set the PIN stays here: the form is showing their recovery code
  // (signing in refreshes this page, so the gate runs again right after setup).
  if (need === "no-owner" && hasOwner && !(await getCurrentUser())) redirect("/login?notice=already_set");
  return null;
}
