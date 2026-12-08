import type { IconName } from "@/components/ui/icon";

/**
 * live  = the tool is ready; the card links to `href`.
 * setup = still being set up ("Being set up" badge); the card opens /app/<slug>, which says so.
 */
export type ModuleStatus = "live" | "setup";

export type ModuleDef = {
  slug: string;
  name: string;
  /** Short line used on the auth panel, the tool page and in search. */
  description: string;
  /** Card copy on the /app hub (Figma EA/ToolCard). Falls back to `description`. */
  cardDescription?: string;
  /** Icon on dark panels (Figma EA/ToolListItem, auth aside). */
  icon: IconName;
  /** Icon on light surfaces (Figma EA/ToolCard IconTile). */
  cardIcon: IconName;
  status: ModuleStatus;
  /**
   * Where the tool lives. Absolute https URLs open in a new tab with rel="noopener noreferrer";
   * paths starting with "/" stay in this app. null = not decided yet (card opens /app/<slug>).
   * Only https URLs and same-site paths are accepted (see toolHref below).
   */
  href: string | null;
  /** The featured tool: large accent card with the "Start here" badge (Figma Tone=Accent). */
  featured?: boolean;
};

// Single source for the hub, the topbar menus/search, the auth panel and /app/[module].
// Add a tool here and it appears everywhere. To launch a tool: set `href` and `status: "live"`.
export const MODULES: readonly ModuleDef[] = [
  {
    slug: "linkedin-os",
    name: "LinkedIn OS",
    description: "Plan, write and schedule LinkedIn content.",
    cardDescription:
      "Plan, write and schedule LinkedIn content, and see which posts start conversations.",
    icon: "linkedin-logo",
    cardIcon: "tool/linkedin-logo",
    // Separate app. Set NEXT_PUBLIC_LINKEDIN_OS_URL (https) once it is deployed for this client.
    status: process.env.NEXT_PUBLIC_LINKEDIN_OS_URL ? "live" : "setup",
    href: process.env.NEXT_PUBLIC_LINKEDIN_OS_URL || null,
    featured: true,
  },
  {
    slug: "prospect-os",
    name: "Prospect OS",
    description: "Find and organize the prospects worth reaching.",
    icon: "users-three",
    cardIcon: "tool/users-three",
    // Separate app. Set NEXT_PUBLIC_PROSPECT_OS_URL (https) once it is deployed for this client.
    status: process.env.NEXT_PUBLIC_PROSPECT_OS_URL ? "live" : "setup",
    href: process.env.NEXT_PUBLIC_PROSPECT_OS_URL || null,
  },
  {
    slug: "api-integrations",
    name: "API Integrations",
    description: "Connect your API keys once and use them in every tool.",
    icon: "plugs-connected",
    cardIcon: "tool/plugs-connected",
    status: "live",
    // Members get the read-only view here; admins are redirected to /admin/integrations.
    href: "/app/api-integrations",
  },
  {
    slug: "kpi-tracker",
    name: "KPI Tracker",
    description: "Track leads, follow-ups and earnings in one place.",
    cardDescription:
      "Track every lead, follow-up and rupee earned in one place, with reminders that don't let a follow-up slip.",
    icon: "chart-line-up",
    cardIcon: "tool/chart-line-up",
    status: "live",
    // Built into Earning AI (src/app/kpi), so it shares the login directly.
    href: "/kpi",
  },
  {
    slug: "seo-os",
    name: "SEO OS",
    description: "Research keywords and plan search content.",
    icon: "globe-simple",
    cardIcon: "tool/globe-simple",
    status: "setup",
    href: null,
  },
  {
    slug: "youtube-automation",
    name: "YouTube Automation",
    description: "Automate the repeatable parts of a YouTube channel.",
    icon: "video-camera",
    cardIcon: "tool/video-camera",
    status: "setup",
    href: null,
  },
  {
    slug: "carousel-maker",
    name: "Carousel Maker",
    description: "Build swipeable carousels from an idea.",
    icon: "stack",
    cardIcon: "tool/stack",
    status: "setup",
    href: null,
  },
];

/**
 * The app switcher (dot-grid menu) shown in every tool's toolbar: Earning AI's own topbar and,
 * through GET /api/sso/apps, LinkedIn OS and the tools that follow. Order and contents follow
 * the LinkedIn OS Figma "App" toolbar (425:41287): the tools, then API Integrations, then Logout
 * (added by each app). KPI Tracker was added on 27 Nov 2026 (Figma "EA · App switcher · KPI Tracker added").
 */
export const SWITCHER_TOOLS = ["linkedin-os", "kpi-tracker", "seo-os", "prospect-os", "carousel-maker", "youtube-automation"] as const;
export const SWITCHER_INTEGRATIONS = "api-integrations";

export type SwitcherItem = {
  slug: string;
  name: string;
  /** "tool" items list the tools; "integrations" is API Integrations (shown after the tools). */
  kind: "tool" | "integrations";
  status: ModuleStatus;
  /** Earning AI's entry for the tool (/app/<slug>), relative to Earning AI. */
  path: string;
};

/**
 * Switcher items in menu order. Every item points at Earning AI's own entry for that tool
 * (/app/<slug>): Earning AI then hands off to the live tool or says it is being set up, so tool
 * URLs live only in MODULES above. API Integrations uses its live in-app path.
 */
export function switcherItems(): SwitcherItem[] {
  const pick = (slug: string, kind: SwitcherItem["kind"]): SwitcherItem[] => {
    const m = getModule(slug);
    if (!m) return [];
    // Tools built into Earning AI (href starting with "/") open directly; others go through /app/<slug>.
    const path = kind === "integrations" || (m.status === "live" && m.href?.startsWith("/")) ? toolHref(m).href : `/app/${m.slug}`;
    return [{ slug: m.slug, name: m.name, kind, status: m.status, path }];
  };
  return [...SWITCHER_TOOLS.flatMap((s) => pick(s, "tool")), ...pick(SWITCHER_INTEGRATIONS, "integrations")];
}

export function getModule(slug: string): ModuleDef | undefined {
  return MODULES.find((m) => m.slug === slug);
}

export type ToolLink = { href: string; external: boolean };

/**
 * Where a tool card / menu item goes. External links must be https; anything else
 * (javascript:, http:, protocol-relative //host) falls back to the in-app tool page, so a bad
 * config value can never become a script URL or an open redirect.
 */
export function toolHref(m: Pick<ModuleDef, "slug" | "status" | "href">): ToolLink {
  const fallback = { href: `/app/${m.slug}`, external: false };
  if (m.status !== "live" || !m.href) return fallback;
  if (/^\/(?![/\\])/.test(m.href)) return { href: m.href, external: false };
  try {
    const url = new URL(m.href);
    if (url.protocol === "https:") return { href: url.toString(), external: true };
  } catch {
    // fall through
  }
  return fallback;
}

export type BadgeTone = "lime" | "success" | "neutral";

/** Badge shown on the card (Figma EA/ToolCard Status). */
export function moduleBadge(m: Pick<ModuleDef, "status" | "featured">): { label: string; tone: BadgeTone } {
  if (m.featured && m.status === "live") return { label: "Start here", tone: "lime" };
  if (m.status === "live") return { label: "Live", tone: "success" };
  return { label: "Being set up", tone: "neutral" };
}
