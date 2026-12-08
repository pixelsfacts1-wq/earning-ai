import { appFromRequest } from "@/lib/sso/app-request";
import { sessionActive, ssoError, ssoJson, ssoUser } from "@/lib/sso/server";
import { UUID_RE } from "@/lib/sso/validate";

/**
 * GET /api/sso/me?user=<id>&since=<session_started_at>   Authorization: Bearer <app token>
 * → 200 { active: true, user } | { active: false }
 *
 * Re-validation for app sessions: active only while the account is approved and the user has not
 * logged out (anywhere) since the app session started. Apps cache the answer for at most 5 minutes.
 */
export async function GET(req: Request) {
  const app = await appFromRequest(req, "me", 1200);
  if (app instanceof Response) return app;

  const params = new URL(req.url).searchParams;
  const userId = params.get("user") ?? "";
  const since = params.get("since") ?? "";
  if (!UUID_RE.test(userId) || since.length > 40 || !Number.isFinite(Date.parse(since))) {
    return ssoError("bad_request", "user and since are required.", 400);
  }
  try {
    const user = await ssoUser(userId);
    if (!(await sessionActive(user, since))) return ssoJson({ active: false });
    return ssoJson({ active: true, user });
  } catch {
    return ssoError("internal_error", "Earning AI could not check this session.", 500);
  }
}
