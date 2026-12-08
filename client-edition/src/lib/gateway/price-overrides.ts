import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { setUnitPriceOverrides } from "./pricing";

/**
 * Loads admin-edited unit prices (public.spend_unit_prices) into pricing.ts. Cached per server
 * instance for 60 s, so a price change applies to new calls within a minute (instantly on the
 * instance that saved it, which calls invalidateUnitPrices()). On a read error the previous
 * prices (or the code defaults) stay in use.
 */
const TTL_MS = 60_000;
let loadedAt = 0;
let inflight: Promise<void> | null = null;

export function invalidateUnitPrices() {
  loadedAt = 0;
}

export async function loadUnitPriceOverrides(): Promise<void> {
  if (Date.now() - loadedAt < TTL_MS) return;
  inflight ??= (async () => {
    try {
      const { data, error } = await createAdminClient().from("spend_unit_prices").select("price_key, usd");
      if (error) throw error;
      setUnitPriceOverrides(new Map((data ?? []).map((r) => [r.price_key, Number(r.usd)])));
      loadedAt = Date.now();
    } catch {
      console.error("[spend] could not load unit prices; using the previous prices");
      loadedAt = Date.now() - TTL_MS + 10_000; // retry in 10 s
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
