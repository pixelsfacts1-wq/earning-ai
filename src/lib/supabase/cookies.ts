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
