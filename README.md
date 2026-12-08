# Earning AI

Users request access, an admin approves them, then they use a hub of AI tools.
Next.js 16 (App Router, Cache Components) + Supabase Auth/Postgres + Tailwind v4.

```bash
cp .env.example .env.local   # fill in values
npm install
npm run dev                  # http://localhost:3000
```

## Environment

| Name | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server | anon (public) key; RLS applies |
| `SUPABASE_SERVICE_ROLE_KEY` | server only | syncs `ADMIN_EMAILS`; API gateway: app-token check, key decryption, usage logging |
| `ADMIN_EMAILS` | server only | comma-separated admin emails (see below) |
| `SITE_URL` | server only | public base URL used in auth email links |
| `INTEGRATIONS_ENCRYPTION_KEY` | server only | AES-256-GCM key for API integration keys: 32 random bytes, base64 (`openssl rand -base64 32`). Changing or losing it makes saved keys unreadable (reconnect them) |
| `GATEWAY_RATE_LIMIT_PER_MIN` | server only, optional | API gateway requests per app per minute, per server instance (default 600) |
| `SSO_CODE_TTL` | server only, optional | Lifetime of single-login codes and sign-out tickets in seconds (10–60, default 60) |
| `SPEND_ALERTS_FROM` | server only, optional | Sender for Spend alert emails, e.g. `Earning AI <alerts@yourdomain.com>` (a domain verified in the workspace's Resend account). Unset = alerts are in-app only |

`SITE_URL` is also the base of the gateway's `fixUrl` links, so set it in every environment.

## Auth model

- `public.profiles` (1:1 with `auth.users`, created by trigger from sign-up metadata):
  `role` = `user | admin`, `status` = `pending | approved | rejected`.
- Only `approved` accounts keep a session. Pending/rejected accounts are signed out
  right after login and shown the matching alert.
- **RLS + column grants + guard trigger**: users read only their own row and may update only
  `full_name`, `company`, `intended_use`. Approved admins read every row and change
  `status`/`decided_*` of `role = 'user'` rows (never their own) through
  `public.decide_access_request(target, decision)`. Nobody can change `role`, `email`, `id`
  through the API.
- **ADMIN_EMAILS** is copied by the server (service role) into `private.admin_emails`
  (schema not exposed, RLS deny-all) via `public.sync_admin_emails()`. Triggers grant
  `admin` + `approved` only once the email is **confirmed**, and discard the sign-up password
  at that moment, so an admin always sets their password through an email link
  (`/reset-password?welcome=admin`, or "Forgot password"). Removing an email demotes the
  account to `user` on the next sync (instance start, login or email confirmation).
  Unset `ADMIN_EMAILS` = keep the stored list; empty value = no admins.
- Sessions are HttpOnly cookies managed by `@supabase/ssr` on the server. There is **no
  browser Supabase client**; call Supabase from Server Components / Actions / Route Handlers.

## Seams for the user area (`/app`) and admin area (`/admin`)

- `src/lib/auth/dal.ts`: `getCurrentUser()`, `requireApproved()`, `requireAdmin()`.
  **Call these in every page, server action and data helper.** Layout gates are not enough:
  Next.js renders pages in parallel with layouts.
- `src/lib/admin.ts`: `listAccessRequests(status?)`, `decideAccessRequest(userId, decision)` + the admin-area read helpers (see "Admin area").
- `src/lib/supabase/server.ts`: request-scoped client (RLS as the signed-in user).
- `src/components/ui/*`: design-system components (Button, ButtonLink, TextField,
  TextAreaField, Alert, IconTile, Icon, Logo, BracketLabel, TextLink). Tokens live in
  `src/app/globals.css` and mirror the Figma variables (`bg-canvas`, `text-secondary`,
  `border-line-strong`, `rounded-sm`, `text-h1`, `shadow-focus-ring` ...).
- `src/lib/modules.ts`: the seven tools (name, slug, icons, status, href). See "User area" below.
- `src/lib/integrations/*`: API Integrations (see "API Integrations").

## User area (`/app`)

Figma "All-in-one-ai" > Use login > `App / All tools` (9:484) and the Topbar open state (39:2546).

| Route | What |
| --- | --- |
| `/app` | Greeting ("Welcome back, <first name>") + tools grid (featured LinkedIn OS card, six others) |
| `/app/[module]` | Tool page for tools without a URL yet ("This tool is being set up"), or a hand-off page with an "Open" button for live ones. Unknown slug = 404 |

`src/app/app/layout.tsx` calls `requireApproved()` and renders `AppShell`; each page also calls
`requireApproved()` itself (the layout gate alone does not protect page output).

**Tool links** live only in `src/lib/modules.ts`. To launch a tool set `status: "live"` and `href`:
an `https://` URL opens in a new tab with `rel="noopener noreferrer"`, a `/path` stays in the app.
Anything else (http:, javascript:, `//host`) is ignored by `toolHref()` and the card falls back to
`/app/<slug>`. `featured: true` gives the large cobalt card with the "Start here" badge; other live
tools show "Live", the rest "Being set up". External tools are plain navigations, so the CSP needs no
change.

**Shared app-shell components** (`src/components/app/`, reuse them in `/admin`):

- `AppShell({ user })`: 16px canvas padding, skip link, `Topbar`, `<main>`. Pass the `CurrentUser`
  from `requireApproved()`/`requireAdmin()`; only name, email and role label reach the browser.
- `Topbar`: tool search (combobox, filters tools, plus "Admin area" for admins; ⌘K / Ctrl+K focuses
  it), notifications (admins: this period's Spend alerts when in-app alerts are on; otherwise the empty state), profile menu (name, email,
  "Admin area" for admins only, Log out via `logoutAction`), and the dot-grid **app switcher** (the
  same list every tool shows, see "App switcher": tools, API Integrations, divider, Log out).
  Menus follow the WAI-ARIA menu-button pattern (Arrow keys, Home/End, Escape returns focus).
- `PageHeader` (EA/PageHeader: eyebrow, title, subtitle, actions), `ToolCard` (EA/ToolCard),
  `StatusBadge`, `Avatar`, `Kbd`, `ToolLink`, `MenuPanel` / `usePopover`.

Icons from Figma: `public/icons/{magnifying-glass,bell,caret-down,dot-grid,arrow-up-right}.svg` and
`public/icons/tool/*.svg` (tool icons in text/primary for light cards; the lime set in
`public/icons/*.svg` stays for the dark auth panel).

## Admin area (`/admin`)

Figma "All-in-one-ai" > Admin login: `App / Access requests` (9:872) and `— none waiting` (9:1116).

| Route | What |
| --- | --- |
| `/admin` | Access requests, Pending tab: pending requests (newest first) + "Recently decided" (last 5) |
| `/admin?status=approved` / `?status=rejected` | Decided requests; a decision can be reversed here (Revoke access / Approve) |
| `/admin/settings` | Read-only: current admins and how `ADMIN_EMAILS` works. No editable settings exist yet |

Admins still land on `/admin` after login; "All tools" (sidebar, logo) goes to `/app`, and the topbar
profile menu in `/app` links back to "Admin area".

- **Shell**: `src/components/app/admin-shell.tsx` = `AppSidebar` (240px, sticky) + Agent 2's `Topbar` and
  `PageHeader`. Below 1024px the sidebar is a native modal `<dialog>` drawer (`sidebar-drawer.tsx`)
  opened from a menu button. The sidebar badge shows the real pending count (hidden at 0).
- **Tabs** (`src/components/admin/status-tabs.tsx`): WAI-ARIA tablist; each tab is a link to `?status=`
  (linkable, works without JS), Arrow/Home/End move between tabs, the list is the `tabpanel`.
- **Decisions**: `DecisionActions` (client) calls the `decideAction` server action
  (`src/app/admin/actions.ts`): `requireAdmin()` → zod (`uuid`, `approved|rejected`) → per-admin rate
  limit (60/min) → `decideAccessRequest()` (RPC as the admin under RLS + guard trigger) → `refresh()`
  so lists, counts and the badge re-render in the same response. Only the name and outcome go back to
  the browser. Reject and Revoke ask for confirmation in a modal; outcomes appear in a focused polite
  live region (Alert). The database allows approved ↔ rejected; nothing goes back to pending.
- **Data helpers** (`src/lib/admin.ts`, all `requireAdmin()` + RLS, no service role):
  `getAccessRequestCounts()` (memoised per request), `listRequestsByStatus()`, `listRecentlyDecided()`,
  `deciderNames()`, `listAdmins()`. Admin accounts are never listed as requests. Lists show at most 200 rows.
- Times are relative ("2h ago"); decision dates ("11 Oct") and tooltips are in UTC.
- Built in the Figma style but not in Figma: hover/focus states on the dark sidebar, inactive
  Access-requests / active Settings icons (Figma icons recoloured), the drawer + menu/close icons
  (Phosphor `list`/`x`), the stacked row layout under 960px container width, Approved/Rejected tab
  rows and their empty states, the confirm dialog, success/error alerts, loading skeleton, `/admin/settings`.
- Non-admins get the not-found page on every `/admin` route. Because the gate runs inside a Suspense
  boundary (Cache Components), the HTTP status is 200, not 404; no admin data is sent.

## API Integrations (`/admin/integrations`, `/app/api-integrations`)

Figma "All-in-one-ai" > section "API Integrations · 22 Oct" (67:1768): overview, provider panel
(connected / test passed / test failed / connect), Disconnect dialog, Add API (custom), empty state,
member view. Workspace-wide keys, managed only by admins; keys are **write-only**.

| Route | Who | What |
| --- | --- | --- |
| `/app/api-integrations` | members | Read-only statuses + "Used by" per provider, "Ask an admin" note. The tool's public URL (hub card, apps menu, search, other apps). `?provider=<id>` (apps' "View integrations status" / "Ask an admin") highlights that row, scrolls to it and, when it is broken, says so with the admin to ask. Admins are redirected to `/admin/integrations` |
| `/admin/integrations` | admins | Admin shell (sidebar: API Integrations active). Connect / replace key / settings / test / disconnect / Add API. `?provider=<id>` opens that provider's panel (gateway `fixUrl`). `?view=spend` = Spend overview (see "API Spend") |

**Providers** (`src/lib/integrations/catalog.ts`): OpenRouter, OpenAI, Anthropic, Google Gemini (AI
models), Exa, Apollo (Lead data), SalesRobot (Outreach), Composio (Automation), Resend (Email), plus
custom APIs (name, category, key, base URL). Built-ins are listed even when not connected; only
connected APIs have a database row (nothing is seeded).

**Storage** (`supabase/migrations/20261022120000_integrations.sql`):

- `public.integrations`: non-secret settings (provider, category, name, base_url, default_model,
  status `connected | error | not_connected`, last test time / ms / sanitised error + code, `used_by`
  app slugs, who saved the key). RLS: approved accounts read, approved admins write. Guard trigger
  stamps `created_*`, `key_saved_*`, `updated_at` and keeps `provider` immutable.
- `public.integration_secrets`: `key_ciphertext` + `key_hint` (prefix…last4). `anon` has no
  privileges; `authenticated` (members **and** admins) has no SELECT on `key_ciphertext`, so the
  ciphertext cannot be read through the Data API by anyone but `service_role`. Admins can read the
  hint and write rows through RLS. Disconnect deletes the integration row; the secret goes with it
  (ON DELETE CASCADE).
- Encryption: AES-256-GCM in server code (`src/lib/integrations/crypto.ts`), random 12-byte IV,
  integration id bound as AAD (a ciphertext copied to another row will not decrypt), versioned
  `v1.` format. The key lives only in the server env, so a database dump or SQL session never
  reveals provider keys (why not Supabase Vault: Vault keeps the decryption key inside the database,
  and reading it needs SECURITY DEFINER functions callable from the API).

**Server actions** (`src/app/admin/integrations/actions.ts`): `saveIntegrationAction`,
`testIntegrationAction`, `disconnectIntegrationAction`, `addCustomIntegrationAction`. Each one:
`requireAdmin()` → zod → per-admin rate limit (tests 10/min, writes 30/min, in-memory per instance)
→ RLS-scoped writes. A new key must pass a connection test before it is saved. A saved key is never
sent to a new base URL (changing the URL requires pasting the key again), so admins cannot read a
key back by pointing it at their own server. Results contain only statuses and short messages;
upstream bodies and keys are never returned or logged. `logging.serverFunctions` is off in
`next.config.ts` so dev logs don't print action arguments.

**Connection tests** (`src/lib/integrations/test-connection.ts`): one cheap, read-only request per
provider from the server, 10 s timeout:

| Provider | Request | Cost |
| --- | --- | --- |
| OpenRouter | `GET /api/v1/key` | free |
| OpenAI | `GET /v1/models` | free |
| Anthropic | `GET /v1/models?limit=1` | free |
| Google Gemini | `GET /v1beta/models?pageSize=1` (bad keys answer 400 `API_KEY_INVALID`) | free |
| Exa | `POST /search` with `{}`: auth is checked first (bad key = 401); a valid key gets 400 for the missing query, so no search runs | $0 |
| Apollo | `GET /api/v1/auth/health` (`is_logged_in`) | free |
| SalesRobot | MCP `tools/call linkedin_account_list {size:1}` (read-only; `tools/list` does not check the key) | free |
| Composio | `GET /api/v3/auth_configs?limit=1` with `x-api-key` | free |
| Resend | `GET /domains` (a sending-only key answers `restricted_api_key` = valid) | free |
| Custom | `GET <base URL>` with `Authorization: Bearer <key>`: 2xx = works, 401/403 = key rejected, 3xx = redirect error | — |

**SSRF** (`src/lib/integrations/net.ts`, used for every test): https only, no credentials in URLs,
`localhost` / `*.local` / `*.internal` / dotless hosts refused, every resolved address checked
against private, loopback, link-local (incl. 169.254.169.254), CGNAT, multicast, reserved, ULA,
NAT64 / 6to4 / IPv4-mapped ranges *inside the socket's DNS lookup* (no rebinding window), redirects
never followed, bodies capped at 64 KB.

**Key access** (`src/lib/integrations/keys.ts`, server-only): `getIntegrationKey(provider | { id }, appSlug)`
returns `{ integrationId, provider, name, key, baseUrl, defaultModel }` only when the integration is
`connected` and `appSlug` is switched on in "Used by"; `lookupKeyForApp()` / `lookupAiForApp()` do the
same but say why not (`not_connected | app_not_enabled | key_error | unreadable`); `resolveAiModel(appSlug)`
applies the fallback rule shown in the UI (first connected AI model, catalog order, that has the app
switched on); `availabilityForApp()` lists statuses without keys. Uses the service role; only the
gateway (below) calls it, after authenticating the app.

## API gateway (`/api/gateway/v1/*`) — how other apps use the keys

Apps (LinkedIn OS today; Prospect OS, SEO OS, YouTube Automation, Carousel Maker later) **never receive
provider keys**. They call providers through Earning AI, server to server, with their own app token;
Earning AI checks the integration, injects the key, forwards the request, streams the answer back and logs
one usage event. Code: `src/lib/gateway/*`, routes `src/app/api/gateway/v1/`.

```
POST|GET|PUT|PATCH|DELETE  /api/gateway/v1/<provider>/<provider path>   Authorization: Bearer <app token>
POST                       /api/gateway/v1/ai/chat/completions          (also /ai/embeddings, /ai/audio/speech, /ai/audio/transcriptions)
ANY                        /api/gateway/v1/custom/<integration id>/<path>
GET                        /api/gateway/v1/status                       what the app can use (no keys; `paused` per provider)
Optional header            X-EA-Feature: draft-reply                    spend is grouped by it ([a-z0-9._:-], ≤ 60)
```

1. **App auth**: one token per app, `eat_<app-slug>_<43 base64url chars>` (256 bits). Only its SHA-256
   is stored (`public.app_clients`); compared in constant time. Cached 30 s per instance, so a rotation or
   revoke takes effect within 30 s. 30 failed attempts per IP per minute are then refused without a lookup.
2. **Rate limit**: `GATEWAY_RATE_LIMIT_PER_MIN` (600) per app per instance, in memory (a speed bump on
   serverless, like the other limiters here).
3. **Allow-list** (`src/lib/gateway/providers.ts`), fixed hosts only; anything else = `path_not_allowed`.
   Built-ins always use their official host (an admin-set base URL on a built-in is ignored here):

   | Provider | Base | Key sent as | Allowed |
   | --- | --- | --- | --- |
   | `openrouter` | openrouter.ai/api/v1 | `Authorization: Bearer` | POST /chat/completions, /completions, /embeddings, /audio/speech, /audio/transcriptions (multipart, ≤ 4 MB) · GET /models, /key, /generation |
   | `openai` | api.openai.com/v1 | Bearer | POST /chat/completions, /responses, /embeddings, /moderations, /audio/speech (text-to-speech), /audio/transcriptions (speech-to-text, multipart, ≤ 4 MB) · GET /models[/id] |
   | `anthropic` | api.anthropic.com/v1 | `x-api-key` (+ `anthropic-version: 2023-06-01` default) | POST /messages, /messages/count_tokens, /chat/completions (OpenAI-compatible) · GET /models |
   | `gemini` | generativelanguage.googleapis.com/v1beta | `x-goog-api-key` (+ Bearer on /openai/*) | POST /models/<m>:generateContent, :streamGenerateContent, :embedContent, :batchEmbedContents, :countTokens, /openai/chat/completions, /openai/embeddings · GET /models |
   | `exa` | api.exa.ai | `x-api-key` | POST /search, /findSimilar, /contents, /answer |
   | `apollo` | api.apollo.io | `x-api-key` | POST /api/v1/mixed_people/api_search, /mixed_companies/search, /people/match, /people/bulk_match · GET /api/v1/organizations/enrich, /auth/health |
   | `salesrobot` | mcp.salesrobot.co | Bearer | POST / (MCP JSON-RPC), DELETE / (end session); `Mcp-Session-Id` passes both ways |
   | `composio` | backend.composio.dev | `x-api-key` | POST /api/v3[.1]/tools/execute/<SLUG> · GET connected_accounts[/id], auth_configs, tools[/SLUG] |
   | `resend` | api.resend.com | Bearer | POST /emails, /emails/batch · GET /emails/<id>, /domains |
   | `custom/<id>` | the API's stored base URL (SSRF-checked every call) | Bearer | any method, any sub-path of the base URL |
   | `ai` | every connected AI model with the app on, **OpenRouter first** (`resolveAiCandidates`) | per provider | POST /chat/completions, /embeddings, /audio/speech, /audio/transcriptions in **OpenAI format**, mapped to each provider's OpenAI-compatible endpoint. Voice is offered by OpenRouter and OpenAI only. `model` missing or `"auto"` = the integration's default model (voice: `AI_AUDIO_MODELS` + `AI_SPEECH_VOICES`: OpenRouter = `microsoft/mai-voice-2.1-flash` voice `en-GB-Harry:MAI-Voice-2.1-Flash` and `openai/gpt-4o-mini-transcribe`; OpenAI = `gpt-4o-mini-tts` voice `onyx` and `gpt-4o-mini-transcribe`. OpenRouter has no OpenAI text-to-speech model; check `GET https://openrouter.ai/api/v1/models?output_modalities=speech` before changing them). OpenRouter-only fields (`reasoning`, `provider`, `models` …) are dropped for other providers. **Fallback**: when a key fails before answering (key rejected, out of credit, rate-limited, provider down / 5xx / 404, timeout, paused by a spend cap) the same request is retried on the next key; request errors (400/422, bad JSON, too large) are not retried. Each failure is logged on its own integration. Response headers `X-EA-Provider`, `X-EA-Model`, `X-EA-Fallback-From` (keys that failed first) |

4. **Integration check**: connected, and the app switched on in "Used by". An integration in `error` (failed
   test, or a provider rejected its key through the gateway) answers `key_rejected` / `integration_not_connected`
   until an admin tests or replaces the key.
5. **Spend limits** (`checkBudget()` in `src/lib/gateway/usage.ts` → `src/lib/spend/budget.ts`): a reached "Pause usage" cap or
   paused workspace budget refuses the call with `budget_exceeded` (see "API Spend"). "Warn only" never blocks.
6. **Forwarding** (`src/lib/gateway/upstream.ts`): https only, every resolved address checked in the socket's
   DNS lookup (same guard as connection tests), redirects never followed. Only `content-type`, `accept`,
   `accept-language` and the provider's own headers (`anthropic-version`/`-beta`, `mcp-session-id`,
   `mcp-protocol-version`, `idempotency-key`, OpenRouter `x-title`/`http-referer`) are forwarded; client
   `Authorization`, cookies, `x-api-key`, forwarding headers etc. are dropped; `key`/`api_key`/`token` query
   parameters are stripped. Request bodies ≤ 2 MB (OpenAI /audio/transcriptions: 4 MB, under Vercel's 4.5 MB limit), responses ≤ 20 MB, 120 s for LLM calls and 60 s otherwise
   (`maxDuration` 300). Responses stream back (SSE included) with only `content-type`, `retry-after`,
   `mcp-session-id`, request ids and rate-limit headers.

**Voice (OpenRouter or OpenAI audio; apps use `/ai/audio/*`)**: OpenRouter reports the exact cost of transcriptions (`usage.cost`), which is used as-is. Otherwise `/audio/speech` is logged with the `model` and priced per input character
(`SPEECH_PRICES_PER_MCHAR`: tts-1 $15, tts-1-hd $30, gpt-4o-mini-tts ≈ $15 per 1M characters); the audio answer
is streamed back and never buffered for usage. `/audio/transcriptions` reads only the multipart `model` field;
it is priced per token when the answer reports tokens (gpt-4o-transcribe, gpt-4o-mini-transcribe in
`MODEL_PRICES_PER_MTOK`), else per reported audio minute (`TRANSCRIBE_PRICES_PER_MIN`, whisper-1 $0.006). Ask
for `response_format: "json"` so usage comes back. All voice prices are estimates in `src/lib/gateway/pricing.ts`.

**Errors** are JSON `{ "error": { code, message, provider, app, fixUrl, upstreamStatus?, upstreamMessage?, retryAfter? } }`
(`X-EA-Error: <code>` header). `upstreamMessage` is the provider's short message with the key and anything
key-shaped removed. `fixUrl` = `${SITE_URL}/admin/integrations?provider=<provider | custom id>`, which opens
that provider's panel.

| Code | HTTP | When |
| --- | --- | --- |
| `app_unauthorized` | 401 | missing / wrong / revoked app token |
| `app_rate_limited` | 429 | the app went over its per-minute limit |
| `path_not_allowed` | 403 | unknown provider, or method + path not in the allow-list |
| `host_not_allowed` | 403 | a custom API's address resolves to a private / local / metadata address |
| `payload_too_large` | 413 | request body over 2 MB |
| `bad_request` | 400 | invalid JSON body, or "ai" with no model to use |
| `integration_not_connected` | 409 | not connected (or needs attention / unreadable key) |
| `app_not_enabled` | 403 | connected, but the app is switched off in "Used by" |
| `key_rejected` | 502 | the provider answered 401/403 (Gemini/Resend: 400 "invalid key"; SalesRobot: MCP tool error 401). The integration is marked `error` with a sanitised `last_error` (OpenRouter moderation 403s excepted) |
| `rate_limited` | 429 | the provider rate-limited the call (`retryAfter`) |
| `budget_exceeded` | 402 | a "Pause usage" cap (this app, this API, or this app through this API) or a paused workspace budget is reached. `fixUrl` = Budgets & alerts, `retryAfter` = seconds until the budget period resets. The message has no amounts (apps may show it to members) |
| `timeout` | 504 | no answer in time |
| `upstream_error` | 502 | any other provider error (`upstreamStatus`), a redirect, or the provider unreachable |
| `internal_error` | 500 | Earning AI could not read its own database |

**Usage / spend** (`public.usage_events`, one row per call after the app is authenticated and the provider is
known): `integration_id, provider, app_slug, endpoint, model, feature, unit, units, tokens_in, tokens_out,
cost_usd, cost_source, status, http_status, latency_ms, error_code`. No bodies, prompts, keys or headers.
Tokens come from OpenAI/OpenRouter `usage`, Anthropic `usage` (also across stream events), Gemini
`usageMetadata`; cost is `reported` when the provider says it (OpenRouter `usage.cost`, which the gateway
asks for with `usage: {include: true}`; Exa `costDollars.total`), otherwise `estimated` from
`src/lib/gateway/pricing.ts` (the one place for prices: Exa $0.005/search, SalesRobot $0.025/action — MCP
`tools/call` only, Composio $0.002/tool execution, Apollo $0.02/credit — matches/enrichments only, the free
people search is 0, Resend $0.0004/email, custom $0.002/call, and per-model token prices), or `unknown`
(cost 0) for models not in the table. Inserts use the service role inside `usage.ts` only; admins read through
RLS; nobody else can read or write. Indexed by time, app, integration and provider for period queries.

**App tokens** (`scripts/app-token.mjs`, service role from `.env.local`):

```bash
node --env-file=.env.local scripts/app-token.mjs rotate linkedin-os   # or: rotate all
node --env-file=.env.local scripts/app-token.mjs revoke seo-os
node --env-file=.env.local scripts/app-token.mjs list                 # metadata only
```

The plaintext goes only to `.app-tokens.local` (gitignored, mode 600) as `EARNING_AI_APP_TOKEN_<APP>`; it is
never printed. Copy it into the app's server env as `EARNING_AI_APP_TOKEN`. Rotation invalidates the old token
(within 30 s).

**Client** (`clients/earning-ai-gateway.js`): dependency-free ESM for Node 18+. Copy it into the app's server
code (never a browser bundle):

```js
// SEO OS, Prospect OS, Carousel Maker, YouTube Automation: same three env-driven lines.
import { gateway, GatewayError } from './earning-ai-gateway.js';
const ea = gateway({ baseUrl: process.env.EARNING_AI_URL, appToken: process.env.EARNING_AI_APP_TOKEN, app: 'seo-os' });

const out = await ea.chat({ messages: [{ role: 'user', content: 'Outline a post about…' }] }, { feature: 'outline' });
const res = await ea.fetch('exa', '/search', { method: 'POST', json: { query: 'B2B SaaS in Pune', numResults: 10 } }, { feature: 'keyword-research' });
const { ai, providers } = await ea.status(); // show "connect X in Earning AI" before calling

try { await ea.fetch('resend', '/emails', { method: 'POST', json: email }, { feature: 'digest' }); }
catch (e) { if (e instanceof GatewayError) return { error: e.toJSON() }; throw e; } // code + fixUrl for the UI
```

**Adding an app**: add its slug to `APPS` in `catalog.ts` and `modules.ts`, extend the `app_slug` / `used_by`
check constraints in a migration, run `scripts/app-token.mjs rotate <slug>`, give the app `EARNING_AI_URL` +
`EARNING_AI_APP_TOKEN`, and switch it on in "Used by" for the providers it needs. **Adding a provider route**:
add the method + path to `UPSTREAMS` in `providers.ts` (and a unit price in `pricing.ts` if it is billed).

Tests: `npm test` (vitest: allow-lists, path normalisation, header injection, usage extraction, cost, error redaction; Spend periods,
formatting, chart model, caps/thresholds; SSO redirect URIs, login `next`, code/state shapes, sign-out window, switcher order).

### Lead sources: API or MCP (Nov 15)

Lead data integrations (Exa, Apollo, **Instantly**, **HeyReach**, custom) are added from the Lead
data card ("Add lead source") or Add API. Instantly, HeyReach and custom APIs can be connected by
**API key** or through their **MCP server** (Streamable HTTP); Apollo and Exa are API only.

| | API | MCP |
|---|---|---|
| Instantly | `https://api.instantly.ai/api/v2`, `Authorization: Bearer <key>` | `https://mcp.instantly.ai/mcp`, same key as Bearer |
| HeyReach | `https://api.heyreach.io/api/public`, `X-API-KEY` | per-workspace Connection URL + MCP key (`X-API-KEY`) |

Stored without new columns: MCP server URL in `base_url`, lead-search tool in `default_model`
(`mcp:<tool>`), a non-default auth header inside the encrypted key (`src/lib/integrations/connection.ts`).
"Discover tools" / "Test connection" = MCP `initialize` + `tools/list` (no tool is run). Changing
the URL, header or connection type needs the key again (saved keys never go to a new address).
`?category=lead_data` scrolls the admin page to the Lead data card.

Gateway for MCP integrations (one usage event per call, budgets apply like REST):

    POST /api/gateway/v1/<provider>/mcp/tools/call     {"name"?: "<tool>", "arguments": {...}} -> {"result": {...}}
    POST /api/gateway/v1/custom/<id>/mcp/tools/call    same for a custom MCP server
    POST /api/gateway/v1/<provider>/mcp/tools/list     {} -> {"tools": [{name, description}], "tool"}

Only the tool chosen in API Integrations can be called (others answer `path_not_allowed`). REST
paths of an MCP-connected provider (and `/mcp/*` of an API-connected one) are refused. `/status`
lists `connection` ("api" | "mcp" | null) and `tool` per provider.

Migration `supabase/migrations/20261115120000_lead_sources.sql` (adds `instantly` / `heyreach` to
the provider checks) must be applied before those two can be saved as built-ins.

## Integration errors in apps (one pattern for every tool)

When an integration a tool needs is broken, every Earning AI app shows the same thing: an inline
alert where the failing feature is, plus one dismissible banner, with one action that leads back to
API Integrations. LinkedIn OS implements it (its `docs/INTEGRATIONS.md`, "Integration errors"); SEO
OS, Prospect OS, Carousel Maker and YouTube Automation follow the same contract.

**Seven problems.** `describeError(err, { role })` / `problemCode(err)` in `clients/earning-ai-gateway.js`
fold every gateway answer into one of them (or `null` for request errors the app handles itself):

| Problem | From gateway codes | Local-key apps map | Who acts | UI |
| --- | --- | --- | --- | --- |
| `integration_not_connected` | `integration_not_connected` | no key configured | admin | keep sample / mock fallback |
| `app_not_enabled` | `app_not_enabled` | — | admin | keep fallback |
| `key_rejected` | `key_rejected`, `upstream_error` 401/402/403 | provider 401/403/402 | admin | keep fallback |
| `budget_exceeded` | `budget_exceeded` (402) | — | admin | keep fallback; reuse the gateway message (no amounts, member-safe) |
| `rate_limited` | `rate_limited` | provider 429 | nobody | "Try again" |
| `provider_unavailable` | `timeout`, `upstream_error` 5xx / unreachable | provider 5xx, timeout, network | nobody | "Try again" |
| `earning_ai_unreachable` | `network_error`, `internal_error`, `app_unauthorized`, `app_rate_limited`, `path_not_allowed`, `host_not_allowed` | — | nobody | "Try again" |

**Shape apps send their own frontend** (same in gateway and local-key mode):
`{ success: false, error, code, provider, providerName, fixUrl, mock, retryAfter? }`. Never an upstream
body or anything key-shaped; messages are one short sentence.

**fixUrl is per viewer** (role from `/api/sso/me` / the app session): admins →
`${SITE_URL}/admin/integrations?provider=<id>` (opens that provider's panel; `budget_exceeded` →
`/admin/integrations/spend/budgets`); members → `${SITE_URL}/app/api-integrations?provider=<id>`
(read-only, highlights the row, names the admin to ask). Apps only follow links to Earning AI's origin.

**UI rules.** Inline alert in the failing panel/step: provider name + plain-language problem + what
still works ("Showing sample ICPs") + one action — admins "Fix in API Integrations" (new tab), members
"Ask an admin" (e.g. copy a ready-to-send note) with a "View integrations status" link; transient
problems get "Try again". Global banner from `/api/gateway/v1/status` (cache ≤ 60 s): providers the
app depends on that are `not_connected` / `app_not_enabled` / `error` / `paused`, the features they
affect, same action; dismissible, shown once per session per provider until its problem changes; don't
repeat a provider that already has an inline alert on screen.

**Earning AI's side.** The gateway marks an integration `error` when a provider rejects its key
(`key_rejected`), so the next status read, the API Integrations alert row and the hub all show it.
`/api/gateway/v1/status` adds `paused: { message, resumes, fixUrl } | null` per usable provider
(`pausesFor()` in `src/lib/spend/budget.ts`, read-only, same 30 s cache as enforcement). The hub
(`/app`) and the app switcher show a warning on a tool's card when an API in its "Used by" is in
`error` or paused (`toolWarnings()` in `src/lib/integrations/tool-health.ts`; Figma "Hub / Tool card ·
integration warning" 107:7099 in section 67:1768): admins "Fix" → the provider panel or Budgets &
alerts, members "Ask an admin" → `/app/api-integrations?provider=<id>`. The card itself still opens the
tool (stretched link; the warning row is a separate control).

## API Spend (`/admin/integrations?view=spend`, `/admin/integrations/spend/*`)

Figma "All-in-one-ai" > section "API Spend · 22 Oct": Overview (87:5139), Near budget (87:5305), Estimates only (87:5969),
API detail (87:5471), App detail (87:5637), Budgets & alerts (87:5803), Empty (87:6135), Member view (87:6301); local
components on the Components page (86:26). Chart colours = Figma collection "Chart" → `--color-series-1…5`,
`--color-series-other`, `--color-pace` in `globals.css`.

| Route | What |
| --- | --- |
| `/admin/integrations?view=spend` | Overview: period (`period=month` default \| `30d` \| `custom&from=YYYY-MM-DD&to=…`, ≤ 92 days), 4 tiles, daily stacked bars By API / By app (budget pace line, hover/keyboard tooltip, screen-reader table), By API and By app tables (rows open the detail pages), near-budget / near-cap and "provider stopped reporting" alerts, empty state |
| `/admin/integrations/spend/api/<provider \| custom id>` | API detail: tiles (OpenRouter: credits left), daily by app, split by app, top models (or endpoints), recent calls |
| `/admin/integrations/spend/app/<slug>` | App detail: tiles, daily by API, split by API, "What costs most" by feature (`?feature=` filters recent calls) |
| `/admin/integrations/spend/calls?api=&app=&feature=&page=` | Full call log for the period, 50 per page ("View all calls") |
| `/admin/integrations/spend/budgets` | Budgets & alerts form (`?cap=api:<id>` \| `app:<slug>` opens that cap) |
| `/admin/integrations/spend/export?period=…` | CSV: one row per UTC day × API × app (calls, failed, cost, reported, estimated). Admins only (404 otherwise), 20/min |
| `/app/api-integrations?view=spend` | Members: "Spend is visible to admins only" (members who open any Spend URL are sent here; every other `/admin` URL still 404s) |

**Members see no costs.** The Spend tab is admin-only; the admin layout redirects a member on a Spend URL to the notice
(the proxy flags Spend paths with an internal header it always overwrites). When a "Pause usage" limit is hit, members see a
"<tool> is paused until <date> — ask an admin" alert on `/app/api-integrations` (no amounts; read with the service role
through `pausedNotices()`).

**Data** (`supabase/migrations/20261022180000_spend.sql`, RLS: approved admins only; members/anon get nothing):

- `spend_settings` (one row): `budget_usd` (null = not set), `reset_day` 1–28, `default_action` warn\|pause (workspace budget),
  `thresholds` (default 80, 100), `email_alerts`, `inapp_alerts`, `muted_admins` (admins unticked under "Send alerts to"; new admins
  get alerts by default).
- `spend_caps`: `integration_id` (per API) and/or `app_slug` (per tool; both = that tool through that API), `amount_usd`, `action`.
- `spend_unit_prices`: overrides of `pricing.ts` unit prices (`exa`, `salesrobot`, `composio`, `apollo`, `resend`, `custom`,
  `custom:<integration id>`). The gateway loads them with a 60 s cache (`price-overrides.ts`).
- `spend_alerts`: one row per period × budget/cap × threshold (unique), written by the server (service role), read by admins.
- Aggregation is SQL, `SECURITY INVOKER` (usage_events RLS applies to the caller): `spend_rollup(from, to)` (API × app × feature ×
  model/endpoint), `spend_daily(from, to)` (UTC day × API × app), `spend_period_totals(from)` (integration × app, for enforcement).
  Pages call them with the admin's session (`src/lib/spend/views.ts`); pure shaping in `model.ts`, periods in `period.ts`, limits in
  `limits.ts` (unit tests: `src/lib/spend/spend.test.ts`). Spend groups built-ins by provider and custom APIs by row id. All days are UTC.

**Reported vs estimated.** Reported = the provider returned the cost with the call (OpenRouter `usage.cost`, Exa `costDollars`).
Everything else is estimated (tokens × list price per model; units × unit price). If a provider that reported costs in the period
returns only estimates since some day, the overview shows the "showing estimates" alert and the row badge turns Estimated; it flips
back by itself when reported costs return. OpenRouter "Credits left" is read on demand from `GET /api/v1/credits` (fallback: the key's
`limit_remaining`), cached 15 min per instance; otherwise it says "Not available". There is no provider usage-API sync or cron.

**Enforcement + alerts** (`src/lib/spend/budget.ts`): before each upstream call the gateway checks one cached state per server
instance (settings, caps, this period's spend per integration × app), refreshed at most every **30 s**. Slack: a cap can be overshot by
what is spent within those 30 s on each instance (plus calls in flight); a change saved on another instance applies within 30 s (the
saving instance drops its cache at once). If the state can't be read the gateway **fails open** and logs once (a cost guard, not access
control). On each refresh, threshold crossings are inserted into `spend_alerts` (`ON CONFLICT DO NOTHING`, so each fires once per
period even across instances) and the newly inserted ones are emailed to the admins through the workspace's connected **Resend**
integration when `SPEND_ALERTS_FROM` is set and email alerts are on; otherwise alerts are in-app only (topbar bell + banner on the
Integrations tab). Saving Budgets & alerts also records crossings immediately. Slack alerts are shown as "coming soon" (not built).
Periods start on the reset day (UTC) and last one month; "Pause usage" blocks until the next reset or until an admin raises the cap.

## Single login (SSO) for the tools

People log in once here; tools (LinkedIn OS today) sign them in through Earning AI. Only **approved**
accounts (members and admins) get through; pending / rejected never. Authorization-code style with a
server-to-server exchange. Code: `src/lib/sso/*`, `src/app/sso/*`, `src/app/api/sso/*`; schema
`supabase/migrations/20261022210000_sso.sql`.

```
Browser  GET  /sso/authorize?app=<slug>&redirect_uri=<registered callback>&state=<random>
              → /login?next=… if needed → 302 <callback>?code=eac_…&state=…
App      POST /api/sso/token   {code, redirect_uri}        Bearer <app token>
              → { user: { id, email, full_name, role, status }, session_started_at }
App      GET  /api/sso/me?user=<id>&since=<session_started_at>   → { active, user? }  (cache ≤ 5 min)
App      POST /api/sso/logout  {user, since}               → { ticket }  (records the sign-out)
Browser  GET  /sso/logout?ticket=eao_…                     → global sign-out → /login?notice=signed_out
App      GET  /api/sso/apps                                 → the app switcher (below)
```

- **Redirect URIs**: `public.app_clients.redirect_uris` per app, exact string match, no wildcards, no
  query/fragment. `http://localhost…` callbacks are honoured only while `SITE_URL` is localhost, so
  production never sends a code to a localhost listener. An unregistered callback gets a plain 400
  page (never a redirect). Register with
  `node --env-file=.env.local scripts/app-token.mjs redirects <app> <uri> [uri…]` (replaces the list;
  cached 30 s). LinkedIn OS: `https://linkedin-os-app-bhupeesh-p.vercel.app/api/sso/callback`,
  `http://localhost:8787/api/sso/callback`.
- **Codes** (`public.sso_codes`): `eac_` + 256 random bits, only the SHA-256 stored, bound to app + user
  + redirect URI, ≤ 60 s (`SSO_CODE_TTL`), consumed by one conditional UPDATE (unused and unexpired), so
  replays, expired codes, other apps' codes and a different redirect_uri all get `invalid_grant`.
  Sign-out tickets (`eao_`) use the same table (`purpose = 'logout'`).
- **Login `next`**: `/login?next=` accepts only `/sso/authorize?…` on this origin (`safeNext`), so the
  login form is not an open redirect. After logging in the form does a full-page navigation there.
- **Sign-out everywhere**: `public.sso_user_state.signed_out_at`. Every logout (Earning AI's Log out =
  `logoutAction`, now `scope: "global"`, and a tool's Logout) stamps it; `/api/sso/me` reports app
  sessions that started earlier as inactive, so tools drop them within their re-check window (5 min).
- **Logout forgery**: tickets are minted only server to server with the app token, work once for
  ≤ 60 s and only for the account signed in here. `/sso/logout` without a valid ticket never signs
  anyone out: it sends signed-in users to `/logout`, a confirmation page with a POST form.
- **Limits** (per instance, like the other limiters): `/sso/authorize` 30/min per IP, `/sso/logout`
  ticket checks 30/min per IP, `/api/sso/token` 120/min per app, `/me` 1200/min per app, plus the
  gateway's 30 failed app-token attempts per IP per minute.
- **Data**: apps get id, email, full_name, role, status. Nothing else. `/api/sso/*` is excluded from
  the proxy (no cookies, server to server).
- **Tables** are service-role only (anon/authenticated revoked + a restrictive deny-all policy).

### App switcher (the toolbar every tool shows)

`switcherItems()` in `src/lib/modules.ts` is the only list: the tools in `SWITCHER_TOOLS` order
(LinkedIn OS, SEO OS, Prospect OS, Carousel Maker, YouTube Automation, from the LinkedIn OS Figma "App"
toolbar 425:41287; KPI Tracker is not in that menu, add its slug to show it everywhere), then API
Integrations. Earning AI's own topbar renders it (live tools open directly, the rest `/app/<slug>`),
followed by a divider and Log out. Other tools fetch `GET /api/sso/apps` (app token) →
`[{ slug, name, kind: "tool" | "integrations", status, href: "${SITE_URL}/app/<slug>", current }]` and
render: dot-grid button → menu with those items (the caller marked `current`), then Logout = the
tool's own logout route (→ `/sso/logout?ticket=…`). WAI-ARIA menu button: Enter/Space/ArrowDown open
and focus the first item, Arrow keys/Home/End move, Escape closes and returns focus, outside click
and Tab close.

### Adding single login to a new tool (SEO OS, Prospect OS, Carousel Maker, YouTube Automation)

1. Have its app token (see "App tokens") and register its callback(s):
   `scripts/app-token.mjs redirects <slug> https://<tool>/api/sso/callback [http://localhost:<port>/api/sso/callback]`.
2. Copy `clients/earning-ai-gateway.js` into the tool's server code and use `ea.sso.*`:
   `authorizeUrl({ redirectUri, state })`, `exchange(code, redirectUri)`, `me(userId, since)`,
   `logout(userId, since)` + `logoutUrl(ticket)`, `apps()`.
3. Server routes, same as LinkedIn OS (`backend/src/sso.js` there is a working reference):
   `/api/sso/login` (random `state` in a signed, HttpOnly, SameSite=Lax, 10-min cookie; relative
   `return` only), `/api/sso/callback` (constant-time state check, exchange, then its own session
   cookie: HttpOnly, Secure, SameSite=Lax, `__Host-` prefix, HMAC-signed with a server-only
   `SESSION_SECRET`, ≤ 12 h, new on every login), `/api/sso/session`, `POST /api/sso/logout` (CSRF:
   custom header + Origin check).
4. Gate every page and every API route on that cookie, and re-check `ea.sso.me()` at most every
   5 minutes; fail closed when Earning AI is unreachable.
5. Toolbar: the dot-grid switcher from `ea.sso.apps()` + Logout, as above.
6. Set `status: "live"` + `href` for the tool in `MODULES`.

## KPI Tracker (`/kpi`)

Figma "All-in-one-ai" > page "KPI Traker": v1 (`548:19617`, screens 01–10) and v2 additions (`615:21241`, screens 11–27 + 02b quick view).
A team CRM built into Earning AI, so it uses the same login (`/kpi` is a protected prefix in `src/proxy.ts`).

- **Pages** (`src/app/kpi`): Dashboard, Leads (list, filters, bulk actions, `?lead=<id>` quick view), Lead detail (`/kpi/leads/[id]`),
  Follow-ups, Pipeline, Earnings, Appointments, Factory visits, Reports, Settings (`?tab=sources|routing|targets|reminders|email|import`),
  and `/kpi/export?type=leads|payments` (CSV, formula-safe).
- **Data**: `kpi_leads`, `kpi_activities` (notes, comments with `mentions`, calls, emails, stage changes), `kpi_follow_ups`, `kpi_payments`,
  `kpi_appointments`, `kpi_settings` (single row), `kpi_email_templates`, `kpi_notifications`. Migration `supabase/migrations/20261127120000_kpi_tracker.sql`.
  RLS: approved accounts share leads/follow-ups/appointments; payments are admin-all, members only their own; settings and lead deletes are admin-only;
  `public.kpi_team()` exposes approved teammates' names for owner pickers and @mentions; a trigger turns @mentions into notifications.
- **Reads** go through `src/lib/kpi/data.ts` (per-request cached, `requireApproved()` in every helper); **writes** are the server actions in
  `src/app/kpi/actions.ts` (zod + rate limit + RLS). UI pieces live in `src/components/kpi` (icons exported from the Figma library).
- **Repeating follow-up reminder** (`src/components/kpi/reminders.tsx`): polls `dueRemindersAction` every 30 s; each overdue follow-up of the
  caller shows a pop-up; × hides it until the repeat interval (Settings → Reminder rules, default 5 min) passes. It stops only when the follow-up is
  logged with a comment, snoozed, or the lead/payment closes. Sound and browser notifications follow the settings and quiet hours.
- **Email**: "Send email" merges the template, logs the email on the lead and opens the user's own mail app (mailto). No provider key is used.
- Hub card + switcher: `kpi-tracker` in `src/lib/modules.ts` is `live` with `href: "/kpi"`; `switcherItems()` sends built-in tools straight to their path.

## Supabase setup checklist (per environment)

1. Run `supabase/migrations/*.sql` in order (`20261022150000_gateway.sql` = `app_clients` + `usage_events`,
   `20261022180000_spend.sql` = Spend settings, caps, unit prices, alerts and aggregation functions,
   `20261022210000_sso.sql` = single login: `app_clients.redirect_uris`, `sso_codes`, `sso_user_state`).
2. Auth > URL configuration: Site URL = `SITE_URL`; add `${SITE_URL}/**` to redirect URLs.
3. Auth > Email templates: paste `supabase/templates/*.html` (token-hash links work in any
   browser; the default templates also work via `/auth/confirm?code=` in the same browser).
4. Auth > SMTP: configure a custom SMTP provider. The built-in sender is heavily rate-limited
   and only for testing.
