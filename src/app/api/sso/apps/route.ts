import { switcherItems } from "@/lib/modules";
import { siteUrl } from "@/lib/site-url";
import { appFromRequest } from "@/lib/sso/app-request";
import { ssoJson } from "@/lib/sso/server";

/**
 * GET /api/sso/apps   Authorization: Bearer <app token>
 * → 200 { apps: [{ slug, name, kind: "tool" | "integrations", status, href, current }] }
 *
 * The app switcher for every tool's toolbar, from src/lib/modules.ts (the only list). `href` is
 * Earning AI's entry for that tool, so tool URLs stay in Earning AI. `current` marks the caller.
 * The same for every approved user (API Integrations sends admins on to the admin page).
 */
export async function GET(req: Request) {
  const app = await appFromRequest(req, "apps", 120);
  if (app instanceof Response) return app;
  const base = siteUrl();
  const apps = switcherItems().map((i) => ({
    slug: i.slug,
    name: i.name,
    kind: i.kind,
    status: i.status,
    href: `${base}${i.path}`,
    current: i.slug === app,
  }));
  return ssoJson({ apps });
}
