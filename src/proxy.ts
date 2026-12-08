import type { NextRequest } from "next/server";
import { redirectWithCookies, updateSession } from "@/lib/supabase/proxy";

const PROTECTED_PREFIXES = ["/app", "/admin", "/kpi"];
export const SPEND_LINK_HEADER = "x-ea-spend-link";

function isSpendPath(pathname: string, params: URLSearchParams) {
  return pathname.startsWith("/admin/integrations/spend") || (pathname === "/admin/integrations" && params.get("view") === "spend");
}

function isProtected(pathname: string) {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// Runs before every page request: keeps the Supabase session fresh and bounces
// signed-out visitors away from protected areas. Role/status checks happen on the
// server in layouts and actions (src/lib/auth/dal.ts), because the proxy only sees the JWT.
export async function proxy(request: NextRequest) {
  // Spend links: the admin layout sends members who open one to the "admins only" notice
  // instead of the 404 every other /admin URL gives them. Always overwritten, never trusted
  // for access: it only picks which of two non-admin responses to show.
  request.headers.delete(SPEND_LINK_HEADER);
  if (isSpendPath(request.nextUrl.pathname, request.nextUrl.searchParams)) request.headers.set(SPEND_LINK_HEADER, "1");
  const { response, userId } = await updateSession(request);

  if (!userId && isProtected(request.nextUrl.pathname)) {
    return redirectWithCookies(request, response, "/login");
  }

  if (isProtected(request.nextUrl.pathname)) {
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  matcher: [
    // Everything except the server-to-server API gateway, SSO and app endpoints (app tokens, no
    // cookies), static assets and image optimisation files.
    "/((?!api/gateway/|api/sso/|api/apps/|_next/static|_next/image|favicon.ico|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
