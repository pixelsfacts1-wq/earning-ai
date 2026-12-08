import type { AvatarTone } from "@/components/app/avatar";
import type { IconName } from "@/components/ui/icon";

/**
 * API Integrations catalog: the built-in providers, the categories they are grouped in and the
 * apps that can use a key. Shared by server and client code (no secrets here).
 */

export const CATEGORIES = ["ai_models", "lead_data", "outreach", "automation", "email", "custom"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_INFO: Record<Category, { label: string; purpose?: string }> = {
  ai_models: { label: "AI models", purpose: "used for writing, research and replies" },
  lead_data: { label: "Lead data", purpose: "find and enrich prospects · LinkedIn OS shows these as lead sources" },
  outreach: { label: "Outreach" },
  automation: { label: "Automation" },
  email: { label: "Email" },
  custom: { label: "Custom" },
};

export const BUILTIN_PROVIDERS = [
  "openrouter",
  "openai",
  "anthropic",
  "gemini",
  "exa",
  "apollo",
  "instantly",
  "heyreach",
  "salesrobot",
  "composio",
  "resend",
] as const;
export type BuiltinProvider = (typeof BUILTIN_PROVIDERS)[number];
export type Provider = BuiltinProvider | "custom";

export type ProviderDef = {
  id: BuiltinProvider;
  name: string;
  category: Exclude<Category, "custom">;
  /** Row subtitle (Figma ProviderRow "Names" second line). */
  tagline: string;
  initials: string;
  tone: AvatarTone;
  /** Placeholder shown in the Base URL field (the default endpoint, without scheme). */
  defaultBaseUrl: string;
  /** Suggested default models (AI models only). The first is the default. */
  models?: string[];
  /** Where to create a key ("Get one in …" / "Create a new key in …"). */
  keySource: string;
  /** Empty-state "Popular to start with" card copy. */
  pitch?: string;
  /**
   * How it can be connected (Figma "Nov 15 · Lead sources"): by API key, through its MCP server,
   * or either. Missing = API only.
   */
  connections?: ConnectionType[];
  /** Header that carries the key (Add API › "Auth header"). */
  authHeader?: string;
  /** Fixed MCP server URL (Instantly). HeyReach's is per workspace, so it has none. */
  mcpUrl?: string;
  /** Add API › MCP placeholder for the per-workspace server URL and the key field. */
  mcpUrlLabel?: string;
  mcpKeyLabel?: string;
  /** Add API › MCP note ("Where to find these"). */
  mcpHelp?: string;
};

/** API = REST with a key; MCP = a Model Context Protocol server (Streamable HTTP). */
export const CONNECTION_TYPES = ["api", "mcp"] as const;
export type ConnectionType = (typeof CONNECTION_TYPES)[number];

export const PROVIDERS: Record<BuiltinProvider, ProviderDef> = {
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    category: "ai_models",
    tagline: "Routes to 300+ models",
    initials: "OR",
    tone: "ink",
    defaultBaseUrl: "openrouter.ai/api/v1",
    models: ["openai/gpt-4o-mini", "anthropic/claude-sonnet-4.5", "google/gemini-2.5-flash", "openai/gpt-4o"],
    keySource: "OpenRouter → Settings → API keys",
    pitch: "One key for 300+ models. Best first pick.",
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    category: "ai_models",
    tagline: "GPT-4o and embeddings",
    initials: "OA",
    tone: "cobalt",
    defaultBaseUrl: "api.openai.com/v1",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "text-embedding-3-small"],
    keySource: "the OpenAI dashboard → API keys",
    pitch: "GPT-4o for writing and embeddings.",
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic",
    category: "ai_models",
    tagline: "Claude models",
    initials: "AN",
    tone: "warning",
    defaultBaseUrl: "api.anthropic.com/v1",
    models: ["claude-sonnet-4-5", "claude-haiku-4-5", "claude-opus-4-1"],
    keySource: "the Anthropic Console → API keys",
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    category: "ai_models",
    tagline: "Gemini 2.5 models",
    initials: "GG",
    tone: "sky",
    defaultBaseUrl: "googleapis.com/v1beta",
    models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.5-flash-lite"],
    keySource: "Google AI Studio → Get API key",
  },
  exa: {
    id: "exa",
    name: "Exa",
    category: "lead_data",
    tagline: "AI web search for people",
    initials: "EX",
    tone: "lime",
    defaultBaseUrl: "api.exa.ai",
    keySource: "the Exa dashboard → API keys",
    connections: ["api"],
    authHeader: "x-api-key",
    pitch: "Web search that powers prospect research.",
  },
  apollo: {
    id: "apollo",
    name: "Apollo",
    category: "lead_data",
    tagline: "Contact and company data",
    initials: "AP",
    tone: "danger",
    defaultBaseUrl: "api.apollo.io",
    keySource: "Apollo → Settings → Integrations → API",
    connections: ["api"],
    authHeader: "X-Api-Key",
  },
  instantly: {
    id: "instantly",
    name: "Instantly",
    category: "lead_data",
    tagline: "SuperSearch",
    initials: "IN",
    tone: "sky",
    defaultBaseUrl: "api.instantly.ai/api/v2",
    keySource: "Instantly → Settings → Integrations → API keys",
    connections: ["api", "mcp"],
    authHeader: "Authorization",
    mcpUrl: "https://mcp.instantly.ai/mcp",
  },
  heyreach: {
    id: "heyreach",
    name: "HeyReach",
    category: "lead_data",
    tagline: "LinkedIn outreach",
    initials: "HR",
    tone: "danger",
    defaultBaseUrl: "api.heyreach.io/api/public",
    keySource: "HeyReach → Integrations → API",
    connections: ["api", "mcp"],
    authHeader: "X-API-KEY",
    mcpUrlLabel: "Paste your workspace Connection URL",
    mcpKeyLabel: "MCP key (write-only)",
    mcpHelp: "HeyReach → Integrations → HeyReach MCP Server. Each workspace has its own Connection URL and MCP key.",
  },
  salesrobot: {
    id: "salesrobot",
    name: "SalesRobot",
    category: "outreach",
    tagline: "LinkedIn and email outreach",
    initials: "SR",
    tone: "cobalt",
    defaultBaseUrl: "mcp.salesrobot.co",
    keySource: "SalesRobot → Settings → API",
    pitch: "LinkedIn and email outreach for LinkedIn OS.",
  },
  composio: {
    id: "composio",
    name: "Composio",
    category: "automation",
    tagline: "Connects 250+ apps",
    initials: "CP",
    tone: "danger",
    defaultBaseUrl: "backend.composio.dev",
    keySource: "the Composio dashboard → Settings → API keys",
  },
  resend: {
    id: "resend",
    name: "Resend",
    category: "email",
    tagline: "Sends transactional email",
    initials: "RE",
    tone: "ink",
    defaultBaseUrl: "api.resend.com",
    keySource: "Resend → API keys",
  },
};

/** "Popular to start with" on the empty state (Figma 72:4952). */
export const POPULAR_PROVIDERS: BuiltinProvider[] = ["openrouter", "openai", "salesrobot", "exa"];

/** Apps that can be allowed to use a key (the "Used by" switches). Slugs match src/lib/modules.ts. */
export const APPS = [
  { slug: "linkedin-os", name: "LinkedIn OS", icon: "api/app-linkedin-logo" },
  { slug: "prospect-os", name: "Prospect OS", icon: "api/app-users-three" },
  { slug: "seo-os", name: "SEO OS", icon: "api/app-globe-simple" },
  { slug: "youtube-automation", name: "YouTube Automation", icon: "api/app-video-camera" },
  { slug: "carousel-maker", name: "Carousel Maker", icon: "api/app-stack" },
] as const satisfies ReadonlyArray<{ slug: string; name: string; icon: IconName }>;
export type AppSlug = (typeof APPS)[number]["slug"];
export const APP_SLUGS = APPS.map((a) => a.slug) as [AppSlug, ...AppSlug[]];

export function appName(slug: string): string {
  return APPS.find((a) => a.slug === slug)?.name ?? slug;
}

export type IntegrationStatus = "connected" | "error" | "not_connected";

export function isBuiltinProvider(v: string): v is BuiltinProvider {
  return (BUILTIN_PROVIDERS as readonly string[]).includes(v);
}

/** Initials for a custom API: "Northlane CRM" -> "NC". */
export function customInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "API";
  if (parts.length === 1) return Array.from(parts[0]).slice(0, 2).join("").toUpperCase();
  return (Array.from(parts[0])[0] + Array.from(parts[1])[0]).toUpperCase();
}

/** Base URL shown without the scheme ("api.northlane.co/v2"). */
export function displayUrl(url: string): string {
  return url.replace(/^https:\/\//, "").replace(/\/$/, "");
}

/** "1.4 s" / "320 ms". */
export function formatMs(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Connection types a provider offers (custom APIs: both). */
export function connectionsOf(provider: Provider): ConnectionType[] {
  return provider === "custom" ? ["api", "mcp"] : (PROVIDERS[provider].connections ?? ["api"]);
}

/** Row "Connection" pill: "API", "MCP" or "API or MCP" (Figma EA/ProviderRow). */
export function connectionLabel(types: readonly ConnectionType[]): string {
  return types.map((t) => t.toUpperCase()).join(" or ");
}
