import { appFromRequest, smallJson } from "@/lib/sso/app-request";
import { createCode, markSignedOut, sessionActive, ssoError, ssoJson, ssoUser } from "@/lib/sso/server";
import { UUID_RE } from "@/lib/sso/validate";

/**
 * POST /api/sso/logout   Authorization: Bearer <app token>   { user, since }
 * → 200 { ticket }  (or 200 { ticket: null } when that session had already ended)
 *
 * Called by an app's own logout route. Records the sign-out (every app session of this user ends,
 * see /api/sso/me) and returns a one-time sign-out ticket (≤ 60 s, bound to app + user). The app
 * then sends the browser to /sso/logout?ticket=…, which ends the Earning AI session. Only a server
 * holding the app token can mint a ticket, so a third-party page cannot log anyone out.
 */
export async function POST(req: Request) {
  const app = await appFromRequest(req, "logout", 120);
  if (app instanceof Response) return app;

  const body = await smallJson(req);
  const userId = typeof body?.user === "string" ? body.user : "";
  const since = typeof body?.since === "string" ? body.since : "";
  if (!UUID_RE.test(userId) || since.length > 40 || !Number.isFinite(Date.parse(since))) {
    return ssoError("bad_request", "user and since are required.", 400);
  }
  try {
    const user = await ssoUser(userId);
    // A stale or forged session (already signed out) gets no ticket.
    if (!user || !(await sessionActive(user, since))) return ssoJson({ ticket: null });
    await markSignedOut(user.id);
    const ticket = await createCode({ purpose: "logout", app, userId: user.id });
    return ssoJson({ ticket });
  } catch {
    return ssoError("internal_error", "Earning AI could not record the sign-out.", 500);
  }
}
