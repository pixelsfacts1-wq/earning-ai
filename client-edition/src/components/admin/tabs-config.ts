import type { AccessStatus } from "@/lib/auth/types";

/** Shared by the server page and the client StatusTabs. */
export const STATUS_TABS: { status: AccessStatus; label: string }[] = [
  { status: "pending", label: "Pending" },
  { status: "approved", label: "Approved" },
  { status: "rejected", label: "Rejected" },
];

export const REQUESTS_PANEL_ID = "requests-panel";
export const tabId = (status: AccessStatus) => `requests-tab-${status}`;
export const tabHref = (status: AccessStatus) => (status === "pending" ? "/admin" : `/admin?status=${status}`);
