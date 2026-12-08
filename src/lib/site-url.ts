import "server-only";

/** Base URL for links in auth emails. Configure SITE_URL in every deployed environment. */
export function siteUrl(): string {
  const raw = process.env.SITE_URL || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}
