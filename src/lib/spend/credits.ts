import "server-only";
import { requireAdmin } from "@/lib/auth/dal";
import { getWorkspaceKey } from "@/lib/integrations/keys";

/**
 * OpenRouter credit balance for the OpenRouter Spend page ("Credits left"). Read on demand from
 * the admin page (no cron), cached per server instance for 15 minutes. GET /api/v1/credits
 * (total_credits - total_usage); if the key can't read account credits, falls back to the key's
 * own limit (GET /api/v1/key -> limit_remaining). null = not available (shown honestly as such).
 * Fixed host, 8 s timeout, redirects refused; the key never leaves the server.
 */
export type Credits = { remaining: number; source: "account" | "key_limit"; fetchedAt: number };

const TTL_MS = 15 * 60_000;
let cache: { value: Credits | null; at: number } | null = null;

async function getJson(path: string, key: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(`https://openrouter.ai/api/v1${path}`, {
    headers: { authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(8_000),
    redirect: "error",
    cache: "no-store",
  }).catch(() => null);
  if (!res?.ok) return null;
  const j = (await res.json().catch(() => null)) as { data?: Record<string, unknown> } | null;
  return j?.data && typeof j.data === "object" ? j.data : null;
}

export async function openRouterCredits(): Promise<Credits | null> {
  await requireAdmin();
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const resolved = await getWorkspaceKey("openrouter").catch(() => null);
  let value: Credits | null = null;
  if (resolved) {
    const c = await getJson("/credits", resolved.key);
    const total = Number(c?.total_credits);
    const used = Number(c?.total_usage);
    if (Number.isFinite(total) && Number.isFinite(used)) value = { remaining: Math.max(0, total - used), source: "account", fetchedAt: Date.now() };
    else {
      const k = await getJson("/key", resolved.key);
      const rem = k?.limit_remaining;
      if (typeof rem === "number" && Number.isFinite(rem)) value = { remaining: Math.max(0, rem), source: "key_limit", fetchedAt: Date.now() };
    }
  }
  cache = { value, at: Date.now() };
  return value;
}
