import "server-only";
import { headers } from "next/headers";

/**
 * Small in-memory fixed-window limiter for auth actions. It is per server instance, so on
 * serverless it is a speed bump rather than a hard limit; Supabase Auth's own limits still
 * apply behind it. For strict global limits, back this with a shared store (e.g. Redis).
 */
type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;

export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/** Returns true when the action may proceed. */
export function takeToken(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    if (buckets.size > MAX_BUCKETS) buckets.clear();
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

/** Checks every key; all must pass. */
export async function allow(action: string, keys: string[], limit: number, windowMs: number) {
  const ip = await clientIp();
  return [`ip:${ip}`, ...keys].every((k) => takeToken(`${action}:${k}`, limit, windowMs));
}
