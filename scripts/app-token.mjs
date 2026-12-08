#!/usr/bin/env node
/**
 * App tokens for the API gateway (public.app_clients).
 *
 *   node --env-file=.env.local scripts/app-token.mjs rotate <app-slug|all>   new token (old one stops working)
 *   node --env-file=.env.local scripts/app-token.mjs revoke <app-slug>       token stops working
 *   node --env-file=.env.local scripts/app-token.mjs list                    metadata only
 *   node --env-file=.env.local scripts/app-token.mjs redirects <app-slug> <uri> [uri…]
 *                                                     SSO callback URLs (replaces the list; exact
 *                                                     match, https, or http://localhost for dev)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Only the SHA-256 hash is stored.
 * The plaintext token is written to .app-tokens.local (gitignored, mode 600) as
 * EARNING_AI_APP_TOKEN_<APP>=…, and is never printed. Gateways cache tokens for 30 s.
 */
import { createHash, randomBytes } from "node:crypto";
import { chmod, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const APPS = ["linkedin-os", "prospect-os", "seo-os", "youtube-automation", "carousel-maker"];
const FILE = fileURLToPath(new URL("../.app-tokens.local", import.meta.url));
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (node --env-file=.env.local …).");
  process.exit(1);
}

const rest = (path, init = {}) =>
  fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: KEY,
      ...(KEY.startsWith("sb_") ? {} : { authorization: `Bearer ${KEY}` }),
      "content-type": "application/json",
      ...init.headers,
    },
  });

const envName = (app) => `EARNING_AI_APP_TOKEN_${app.toUpperCase().replace(/-/g, "_")}`;

async function saveLocal(app, token) {
  let lines = [];
  try {
    lines = (await readFile(FILE, "utf8")).split("\n").filter(Boolean);
  } catch {
    lines = ["# Earning AI gateway app tokens. Secret: never commit, never paste in chat."];
  }
  const name = envName(app);
  lines = lines.filter((l) => !l.startsWith(`${name}=`));
  if (token) lines.push(`${name}=${token}`);
  await writeFile(FILE, lines.join("\n") + "\n", { mode: 0o600 });
  await chmod(FILE, 0o600);
}

async function rotate(app) {
  const token = `eat_${app}_${randomBytes(32).toString("base64url")}`;
  const hash = createHash("sha256").update(token, "utf8").digest("hex");
  const hint = `eat_${app}_…${token.slice(-4)}`;
  const now = new Date().toISOString();
  const r = await rest("app_clients?on_conflict=app_slug", {
    method: "POST",
    headers: { prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ app_slug: app, token_hash: hash, token_hint: hint, rotated_at: now, revoked_at: null }),
  });
  if (!r.ok) throw new Error(`${app}: could not save (${r.status})`);
  await saveLocal(app, token);
  console.log(`${app}: new token saved (${hint}) -> .app-tokens.local as ${envName(app)}`);
}

async function revoke(app) {
  const r = await rest(`app_clients?app_slug=eq.${app}`, {
    method: "PATCH",
    headers: { prefer: "return=minimal" },
    body: JSON.stringify({ revoked_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error(`${app}: could not revoke (${r.status})`);
  await saveLocal(app, null);
  console.log(`${app}: revoked`);
}

async function list() {
  const r = await rest("app_clients?select=app_slug,token_hint,redirect_uris,created_at,rotated_at,last_used_at,revoked_at&order=app_slug");
  if (!r.ok) throw new Error(`list failed (${r.status})`);
  console.table(await r.json());
}

async function redirects(app, uris) {
  for (const u of uris) {
    const url = new URL(u);
    const local = url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
    if ((url.protocol !== "https:" && !local) || url.search || url.hash || url.username || url.password || url.toString() !== u) {
      throw new Error(`${u}: use a plain https URL (or http://localhost for development), written exactly as the app sends it`);
    }
  }
  const r = await rest(`app_clients?app_slug=eq.${app}`, {
    method: "PATCH",
    headers: { prefer: "return=representation" },
    body: JSON.stringify({ redirect_uris: uris }),
  });
  if (!r.ok) throw new Error(`${app}: could not save (${r.status})`);
  if (!(await r.json()).length) throw new Error(`${app}: no credential yet, run rotate ${app} first`);
  console.log(`${app}: ${uris.length} SSO redirect URI(s) saved (Earning AI caches them for 30 s)`);
}

const [cmd, target, ...rest_] = process.argv.slice(2);
const apps = target === "all" ? APPS : [target];
try {
  if (cmd === "list") await list();
  else if (cmd === "redirects" && APPS.includes(target) && rest_.length) await redirects(target, rest_);
  else if ((cmd === "rotate" || cmd === "revoke") && apps.every((a) => APPS.includes(a))) {
    for (const a of apps) await (cmd === "rotate" ? rotate(a) : revoke(a));
  } else {
    console.error("Usage: scripts/app-token.mjs rotate <app|all> | revoke <app> | list | redirects <app> <uri…>");
    process.exit(1);
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
