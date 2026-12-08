import { appFromRequest, smallJson } from "@/lib/sso/app-request";
import { consumeCode, sessionActive, ssoError, ssoJson, ssoUser } from "@/lib/sso/server";
import { isCodeShaped } from "@/lib/sso/validate";

/**
 * POST /api/sso/token   Authorization: Bearer <app token>   { code, redirect_uri }
 * → 200 { user: { id, email, full_name, role, status }, session_started_at }
 *
 * Redeems a one-time code from /sso/authorize. Works once, within its lifetime, only for the app
 * the code was issued to and only with the same redirect_uri. Approved accounts only.
 */
export async function POST(req: Request) {
  const app = await appFromRequest(req, "token", 120);
  if (app instanceof Response) return app;

  const body = await smallJson(req);
  const code = body?.code;
  const redirectUri = body?.redirect_uri;
  if (!isCodeShaped(code, "login") || typeof redirectUri !== "string" || redirectUri.length > 500) {
    return ssoError("invalid_grant", "The code is invalid, expired or already used.", 400);
  }

  let redeemed;
  try {
    redeemed = await consumeCode({ purpose: "login", code, app, redirectUri });
  } catch {
    return ssoError("internal_error", "Earning AI could not check the code.", 500);
  }
  if (!redeemed) return ssoError("invalid_grant", "The code is invalid, expired or already used.", 400);

  const user = await ssoUser(redeemed.userId).catch(() => null);
  if (!user || !(await sessionActive(user, redeemed.createdAt).catch(() => false))) {
    return ssoError("access_denied", "This account does not have access.", 403);
  }
  return ssoJson({ user, session_started_at: redeemed.createdAt });
}
