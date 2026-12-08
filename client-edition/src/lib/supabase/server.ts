import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { Database } from "./database.types";
import { AUTH_COOKIE_OPTIONS, sessionCookieOptions } from "./cookies";
import { supabaseAnonKey, supabaseUrl } from "./env";

/**
 * Supabase client bound to the current request's auth cookies (anon key + user JWT,
 * so Row Level Security applies). Use in Server Components, Server Actions and Route Handlers.
 * Create one per request; never share it across requests.
 */
export async function createClient() {
  // Auth reads are request-time only. connection() tells Cache Components so explicitly,
  // before supabase-js touches the clock (token expiry checks use Date.now()).
  await connection();
  const cookieStore = await cookies();
  return createServerClient<Database>(supabaseUrl(), supabaseAnonKey(), {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, sessionCookieOptions(options));
          }
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}
