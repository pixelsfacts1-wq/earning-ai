import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { clientIp, takeToken } from "@/lib/auth/rate-limit";
import { consumeCode, markSignedOut } from "@/lib/sso/server";
import { isCodeShaped } from "@/lib/sso/validate";
import { createClient } from "@/lib/supabase/server";

/**
 * GET /sso/logout?ticket=<one-time sign-out ticket>
 *
 * Where an app's Logout lands after its server called POST /api/sso/logout. With a valid ticket for
 * the account signed in here, the Supabase session is ended globally and the browser goes to
 * /login. Logout forgery is not possible: tickets are minted only server to server (app token),
 * work once, for ≤ 60 s, and only for the same user. Anything else (no / used / foreign ticket)
 * never signs anyone out: signed-in users get the /logout confirmation page (a POST form).
 */
function go(request: NextRequest, path: string) {
  const res = NextResponse.redirect(new URL(path, request.nextUrl.origin), 302);
  res.headers.set("cache-control", "no-store");
  res.headers.set("referrer-policy", "no-referrer");
  return res;
}

export async function GET(request: NextRequest) {
  const ticket = request.nextUrl.searchParams.get("ticket");
  const user = await getCurrentUser();

  let ticketUser: string | null = null;
  if (isCodeShaped(ticket, "logout") && takeToken(`sso-logout:ip:${await clientIp()}`, 30, 60_000)) {
    ticketUser = (await consumeCode({ purpose: "logout", code: ticket }).catch(() => null))?.userId ?? null;
  }

  if (!user) return go(request, ticketUser ? "/login?notice=signed_out" : "/login");
  if (ticketUser !== user.id) return go(request, "/logout");

  await markSignedOut(user.id);
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "global" });
  return go(request, "/login?notice=signed_out");
}
