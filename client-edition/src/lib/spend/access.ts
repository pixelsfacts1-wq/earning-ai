import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { requireApproved, type CurrentUser } from "@/lib/auth/dal";

/** Members who follow a Spend link see "Spend is visible to admins only" (Figma 87:6301). */
export const MEMBER_SPEND_URL = "/app/api-integrations?view=spend";

/** For Spend pages and actions: approved admins; members are sent to the admins-only notice. */
export async function requireSpendAdmin(): Promise<CurrentUser> {
  const user = await requireApproved();
  if (user.profile.role !== "admin") redirect(MEMBER_SPEND_URL);
  return user;
}

/**
 * Admin layout gate: like requireAdmin(), but a member on a Spend URL (flag set by the proxy)
 * is redirected to the notice rather than getting the not-found page.
 */
export async function requireAdminOrSpendNotice(): Promise<CurrentUser> {
  const user = await requireApproved();
  if (user.profile.role === "admin") return user;
  if ((await headers()).get("x-ea-spend-link") === "1") redirect(MEMBER_SPEND_URL);
  notFound();
}
