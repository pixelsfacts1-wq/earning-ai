import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { clientIp, takeToken } from "@/lib/auth/rate-limit";
import { createCode, isAppSlug, localDev, redirectUrisFor } from "@/lib/sso/server";
import { isRedirectAllowed, isValidState } from "@/lib/sso/validate";

/**
 * GET /sso/authorize?app=<slug>&redirect_uri=<registered callback>&state=<random>
 *
 * Single login for Earning AI tools. Needs an approved Earning AI session (otherwise /login with
 * `next` pointing back here). Then issues a one-time code (hashed, ≤ 60 s, bound to app + user +
 * redirect URI) and redirects to the app's callback with `code` and `state`. The app exchanges the
 * code server to server at POST /api/sso/token with its app token.
 *
 * Never redirects to a URL that is not exactly one of the app's registered redirect_uris: an
 * invalid request gets a plain 400 page instead (no open redirect, no code leak).
 */

const NO_STORE = { "cache-control": "no-store", "referrer-policy": "no-referrer" };

function invalid(message: string, status = 400) {
  return new Response(`${message}\n\nGo back to the tool and try again, or open Earning AI directly.`, {
    status,
    headers: { ...NO_STORE, "content-type": "text/plain; charset=utf-8" },
  });
}

function redirect(to: URL | string) {
  const res = NextResponse.redirect(to, 302);
  for (const [k, v] of Object.entries(NO_STORE)) res.headers.set(k, v);
  return res;
}

export async function GET(request: NextRequest) {
  if (!takeToken(`sso-authorize:ip:${await clientIp()}`, 30, 60_000)) return invalid("Too many sign-in attempts. Wait a minute.", 429);

  const params = request.nextUrl.searchParams;
  const app = params.get("app");
  const redirectUri = params.get("redirect_uri");
  const state = params.get("state");
  if (!isAppSlug(app) || !isValidState(state)) return invalid("This sign-in link is not valid.");

  let registered: string[];
  try {
    registered = await redirectUrisFor(app);
  } catch {
    return invalid("Earning AI could not check this app right now.", 503);
  }
  if (!isRedirectAllowed(redirectUri, registered, localDev())) return invalid("This app is not allowed to sign in here (unregistered redirect).");

  const user = await getCurrentUser();
  if (!user) {
    const login = new URL("/login", request.nextUrl.origin);
    login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return redirect(login);
  }
  // Pending / rejected accounts never keep a session (see loginAction); refuse them here too.
  if (user.profile.status !== "approved") return redirect(new URL(`/login?notice=${user.profile.status}`, request.nextUrl.origin));

  let code: string;
  try {
    code = await createCode({ purpose: "login", app, userId: user.id, redirectUri });
  } catch {
    return invalid("Earning AI could not sign you in right now.", 503);
  }
  const back = new URL(redirectUri);
  back.searchParams.set("code", code);
  back.searchParams.set("state", state);
  return redirect(back);
}
