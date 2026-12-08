/**
 * Earning AI gateway client. Dependency-free ESM, Node 18+ (global fetch). Copy this file into
 * an app's server code; never ship it (or the app token) to a browser.
 *
 *   import { gateway, GatewayError } from './earning-ai-gateway.js';
 *   const ea = gateway({ baseUrl: process.env.EARNING_AI_URL, appToken: process.env.EARNING_AI_APP_TOKEN, app: 'seo-os' });
 *
 *   // Any allow-listed provider route; the provider key is added by Earning AI.
 *   const res = await ea.fetch('exa', '/search', { method: 'POST', json: { query: 'founders in Pune' } }, { feature: 'keyword-research' });
 *   const data = await res.json();
 *
 *   // OpenAI-format chat on whichever AI model the admin connected for this app ("auto" model).
 *   const out = await ea.chat({ messages: [{ role: 'user', content: 'Hi' }] }, { feature: 'draft-reply' });
 *
 *   // What this app can use right now (no keys).
 *   const status = await ea.status();
 *
 *   // Single login (see Earning AI README, "Single login (SSO)"):
 *   const url = ea.sso.authorizeUrl({ redirectUri: 'https://seo-os.example/api/sso/callback', state });
 *   const { user, session_started_at } = await ea.sso.exchange(code, redirectUri);   // once, ≤ 60 s
 *   const { active, user: fresh } = await ea.sso.me(user.id, session_started_at);    // cache ≤ 5 min
 *   const { ticket } = await ea.sso.logout(user.id, session_started_at);             // → ea.sso.logoutUrl(ticket)
 *   const { apps } = await ea.sso.apps();                                            // toolbar switcher
 *
 * Non-2xx answers from the gateway reject with GatewayError { code, message, provider, app,
 * fixUrl, status, upstreamStatus, upstreamMessage, retryAfter }. Codes: app_unauthorized,
 * app_rate_limited, path_not_allowed, host_not_allowed, payload_too_large, bad_request,
 * integration_not_connected, app_not_enabled, key_rejected, rate_limited, budget_exceeded,
 * timeout, upstream_error, internal_error, and network_error (gateway unreachable, client side).
 *
 * Showing these to people: describeError(err, { role }) folds every code into one of seven
 * integration problems (or null for request errors the app should handle itself) with short copy
 * and the one action that helps: admins get "Fix in API Integrations" (fixUrl), members "Ask an
 * admin" + the read-only API Integrations page. See Earning AI README, "Integration errors in apps".
 *
 *   catch (e) { const p = describeError(e, { role: user.role }); if (p) return { error: p }; throw e; }
 */

export class GatewayError extends Error {
  constructor(body, status) {
    const e = body?.error ?? {};
    super(e.message ?? `Earning AI gateway answered ${status}`);
    this.name = 'GatewayError';
    this.code = e.code ?? (status >= 500 ? 'upstream_error' : 'bad_request');
    this.provider = e.provider ?? null;
    this.app = e.app ?? null;
    this.fixUrl = e.fixUrl ?? null;
    this.status = status;
    this.upstreamStatus = e.upstreamStatus ?? null;
    this.upstreamMessage = e.upstreamMessage ?? null;
    this.retryAfter = e.retryAfter ?? null;
  }
  /** Plain object for API responses (no stack, nothing secret). */
  toJSON() {
    return { code: this.code, message: this.message, provider: this.provider, app: this.app, fixUrl: this.fixUrl, upstreamStatus: this.upstreamStatus, upstreamMessage: this.upstreamMessage };
  }
}

const FEATURE_RE = /^[a-z0-9][a-z0-9._:-]{0,59}$/;

/**
 * @param {{ baseUrl: string, appToken: string, app: string, timeoutMs?: number }} opts
 */
export function gateway({ baseUrl, appToken, app, timeoutMs = 130_000 }) {
  if (!baseUrl || !appToken) throw new Error('Earning AI gateway: baseUrl and appToken are required');
  const site = String(baseUrl).replace(/\/+$/, '');
  const root = `${site}/api/gateway/v1`;

  /** Server-to-server SSO call (/api/sso/*) with the app token. Rejects with GatewayError. */
  async function sso(method, path, body) {
    let res;
    try {
      res = await fetch(`${site}/api/sso/${path}`, {
        method,
        headers: { authorization: `Bearer ${appToken}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) {
      throw new GatewayError({ error: { code: e?.name === 'TimeoutError' ? 'timeout' : 'network_error', message: `Couldn't reach Earning AI (${new URL(site).host})`, app } }, 0);
    }
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new GatewayError(json ?? { error: { message: `Earning AI answered ${res.status}`, app } }, res.status);
    return json;
  }

  /**
   * @param {string} provider  'openrouter' | 'openai' | 'anthropic' | 'gemini' | 'exa' | 'apollo' | 'salesrobot' | 'composio' | 'resend' | 'ai' | `custom/${string}`
   * @param {string} path      provider path, e.g. '/chat/completions' (query string allowed; a
 *                           trailing slash is dropped; '/' = the provider's base URL)
   * @param {RequestInit & { json?: unknown }} [init]
   * @param {{ feature?: string }} [meta]
   * @returns {Promise<Response>} the provider's 2xx response (streamable)
   */
  async function call(provider, path, init = {}, meta = {}) {
    const { json, headers: given, ...rest } = init;
    const headers = new Headers(given);
    headers.set('authorization', `Bearer ${appToken}`);
    if (json !== undefined) headers.set('content-type', 'application/json');
    const feature = String(meta.feature ?? '').toLowerCase();
    if (FEATURE_RE.test(feature)) headers.set('x-ea-feature', feature);
    // Next.js drops trailing slashes (with a redirect, which is not followed), so send none.
    const [rawPath, query = ''] = String(path ?? '').split(/\?(.*)/s, 2);
    const clean = rawPath.replace(/^\/+|\/+$/g, '');
    const url = `${root}/${provider}${clean ? `/${clean}` : ''}${query ? `?${query}` : ''}`;
    let res;
    try {
      res = await fetch(url, {
        ...rest,
        headers,
        body: json !== undefined ? JSON.stringify(json) : rest.body,
        redirect: 'manual',
        signal: rest.signal ?? AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const err = new GatewayError({ error: { code: e?.name === 'TimeoutError' ? 'timeout' : 'network_error', message: `Couldn't reach Earning AI (${new URL(root).host})`, provider, app } }, 0);
      throw err;
    }
    if (res.ok) return res;
    const body = await res.json().catch(() => null);
    throw new GatewayError(body ?? { error: { message: `Earning AI gateway answered ${res.status}`, provider, app } }, res.status);
  }

  return {
    app,
    fetch: call,
    /** OpenAI-format chat completion on the app's AI model (model defaults to the admin's choice). */
    async chat(body, meta) {
      const res = await call('ai', '/chat/completions', { method: 'POST', json: { model: 'auto', ...body } }, meta);
      return res.json();
    },
    /** Which providers this app can use, and which AI model "ai" resolves to. */
    async status() {
      const res = await call('status', '', { method: 'GET' });
      return res.json();
    },
    /** Single login through Earning AI. Codes and tickets are one-time and expire in ≤ 60 s. */
    sso: {
      /** Where to send a signed-out browser. `state`: random, also kept in a short-lived cookie. */
      authorizeUrl({ redirectUri, state }) {
        const u = new URL(`${site}/sso/authorize`);
        u.searchParams.set('app', app);
        u.searchParams.set('redirect_uri', redirectUri);
        u.searchParams.set('state', state);
        return u.toString();
      },
      /** Redeems the callback's code → { user: { id, email, full_name, role, status }, session_started_at }. */
      exchange: (code, redirectUri) => sso('POST', 'token', { code, redirect_uri: redirectUri }),
      /** Re-validation → { active, user? }. Cache the answer for at most 5 minutes. */
      me: (userId, since) => sso('GET', `me?user=${encodeURIComponent(userId)}&since=${encodeURIComponent(since)}`),
      /** Records the sign-out everywhere → { ticket } (null when that session had already ended). */
      logout: (userId, since) => sso('POST', 'logout', { user: userId, since }),
      /** Where the browser goes after logout: ends the Earning AI session (without a ticket: a confirm page, or /login). */
      logoutUrl: (ticket) => (ticket ? `${site}/sso/logout?ticket=${encodeURIComponent(ticket)}` : `${site}/sso/logout`),
      /** The toolbar app switcher → { apps: [{ slug, name, kind, status, href, current }] }. */
      apps: () => sso('GET', 'apps'),
    },
  };
}

/* ---------- integration problems for the app's UI ---------- */

/**
 * The seven integration problems every Earning AI app shows the same way:
 *   integration_not_connected · app_not_enabled · key_rejected · budget_exceeded (admin must act;
 *   keep a sample / mock fallback) and rate_limited · provider_unavailable · earning_ai_unreachable
 *   (transient; offer "Try again").
 */
export const PROBLEM_CODES = ['integration_not_connected', 'app_not_enabled', 'key_rejected', 'budget_exceeded', 'rate_limited', 'provider_unavailable', 'earning_ai_unreachable'];

const PROVIDER_NAMES = { ai: 'AI model', openrouter: 'OpenRouter', openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Google Gemini', exa: 'Exa', apollo: 'Apollo', composio: 'Composio', salesrobot: 'SalesRobot', resend: 'Resend' };

/** A gateway error code (+ upstream status) → one of PROBLEM_CODES, or null for request errors. */
export function problemCode(err) {
  const code = err?.code;
  if (PROBLEM_CODES.includes(code)) return code;
  if (code === 'timeout') return 'provider_unavailable';
  if (code === 'upstream_error') {
    const s = Number(err.upstreamStatus) || 0;
    if (s === 401 || s === 402 || s === 403) return 'key_rejected';
    if (s === 429) return 'rate_limited';
    return !s || s >= 500 ? 'provider_unavailable' : null;
  }
  if (['network_error', 'internal_error', 'app_unauthorized', 'app_rate_limited', 'path_not_allowed', 'host_not_allowed'].includes(code)) return 'earning_ai_unreachable';
  return null;
}

/**
 * What to show for an error: { code, provider, providerName, title, message, transient, action }
 * or null when it is not an integration problem. `role` = the signed-in Earning AI user's role
 * ('admin' | 'user'); `name` overrides the provider's display name. Never includes upstream
 * bodies: only Earning AI's own (member-safe) budget message is reused.
 */
export function describeError(err, { role = 'user', name } = {}) {
  const code = problemCode(err);
  if (!code) return null;
  const provider = err.provider ?? null;
  const label = name ?? PROVIDER_NAMES[provider] ?? (provider ? 'This API' : 'Earning AI');
  let site = null;
  try {
    site = err.fixUrl ? new URL(err.fixUrl).origin : null;
  } catch {
    site = null;
  }
  const title = {
    integration_not_connected: `${label} isn’t connected`,
    app_not_enabled: `${label} is switched off for this tool`,
    key_rejected: `${label} rejected its key`,
    budget_exceeded: `${label} is paused by a spending limit`,
    rate_limited: `${label} is busy`,
    provider_unavailable: `${label} isn’t responding`,
    earning_ai_unreachable: 'Can’t reach Earning AI',
  }[code];
  const message = {
    integration_not_connected: `Connect ${label} in Earning AI’s API Integrations and switch this tool on under “Used by”.`,
    app_not_enabled: `${label} is connected, but this tool is switched off under “Used by” in API Integrations.`,
    key_rejected: `${label} refused the saved key (invalid, revoked or out of credit). It needs a new key in API Integrations.`,
    budget_exceeded: err.message || 'A “Pause usage” limit was reached in Earning AI.',
    rate_limited: `${label} is limiting requests right now. Try again in a minute.`,
    provider_unavailable: `${label} didn’t answer in time. Try again shortly.`,
    earning_ai_unreachable: 'This tool couldn’t reach Earning AI. Try again in a moment.',
  }[code];
  const transient = code === 'rate_limited' || code === 'provider_unavailable' || code === 'earning_ai_unreachable';
  const admin = role === 'admin';
  const action = transient
    ? { kind: 'retry', label: 'Try again' }
    : admin
      ? { kind: 'fix', label: 'Fix in API Integrations', href: err.fixUrl ?? (site ? `${site}/admin/integrations` : null) }
      : { kind: 'ask', label: 'Ask an admin', href: site ? `${site}/app/api-integrations${provider && provider !== 'ai' && code !== 'budget_exceeded' ? `?provider=${encodeURIComponent(provider)}` : ''}` : null };
  return { code, provider, providerName: label, title, message, transient, action };
}
