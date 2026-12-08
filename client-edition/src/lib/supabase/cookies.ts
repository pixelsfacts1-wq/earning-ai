import type { CookieOptions } from "@supabase/ssr";

// The app never uses a browser Supabase client: every auth call goes through server
// actions and route handlers. That lets the session cookies be HttpOnly, so injected
// script cannot read the tokens.
export const AUTH_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
};

/**
 * PIN edition: auth cookies are browser-session cookies (no Max-Age / Expires), so closing the
 * browser means entering the PIN again. Deletions (Max-Age 0) are passed through unchanged.
 */
export function sessionCookieOptions(options: CookieOptions | undefined): CookieOptions {
  const merged: CookieOptions = { ...options, ...AUTH_COOKIE_OPTIONS };
  if (merged.maxAge === 0 || (merged.expires && new Date(merged.expires).getTime() <= Date.now())) return merged;
  delete merged.maxAge;
  delete merged.expires;
  return merged;
}
