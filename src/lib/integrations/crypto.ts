import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM for integration keys. The 32-byte key comes from INTEGRATIONS_ENCRYPTION_KEY
 * (base64), which exists only in the server environment: the database stores ciphertext it
 * cannot decrypt, so a database dump, backup or SQL session never reveals a provider key.
 *
 * Format: "v1.<iv>.<tag>.<ciphertext>" (base64url, 12-byte random IV, 16-byte tag).
 * The integration id is bound as additional authenticated data, so a ciphertext copied onto
 * another row fails to decrypt.
 */

const VERSION = "v1";

function key(): Buffer {
  const raw = process.env.INTEGRATIONS_ENCRYPTION_KEY;
  if (!raw) throw new Error("INTEGRATIONS_ENCRYPTION_KEY is not set");
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32) throw new Error("INTEGRATIONS_ENCRYPTION_KEY must be 32 bytes (base64)");
  return buf;
}

/** True when the server can encrypt (used to show a clear setup error instead of a crash). */
export function encryptionConfigured(): boolean {
  try {
    key();
    return true;
  } catch {
    return false;
  }
}

function aad(integrationId: string) {
  return Buffer.from(`earning-ai:integration:${integrationId}`, "utf8");
}

export function encryptSecret(plaintext: string, integrationId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(aad(integrationId));
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), ct.toString("base64url")].join(".");
}

export function decryptSecret(payload: string, integrationId: string): string {
  const [version, ivB64, tagB64, ctB64] = payload.split(".");
  if (version !== VERSION || !ivB64 || !tagB64 || !ctB64) throw new Error("Unsupported secret format");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(ivB64, "base64url"));
  decipher.setAAD(aad(integrationId));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, "base64url")), decipher.final()]).toString("utf8");
}

/**
 * Masked hint shown after saving (Figma "sk-or-v1-…ab12"): a short, non-secret prefix such as
 * "sk-or-v1-" or "exa_" plus the last 4 characters. Short keys show only the last 2, very short
 * keys nothing, so the hint never gives away a meaningful part of the key.
 */
export function keyHint(secret: string): string {
  const s = secret.trim();
  if (s.length < 12) return "…";
  if (s.length < 20) return `…${s.slice(-2)}`;
  // Leading lowercase groups like "sk-", "or-", "v1-", "exa_" (max 3 groups, max 12 chars).
  let prefix = "";
  const groups = /^(?:[a-z][a-z0-9]{0,5}[-_]){1,3}/.exec(s)?.[0].match(/[a-z][a-z0-9]{0,5}[-_]/g) ?? [];
  for (const g of groups) {
    if ((prefix + g).length > 12) break;
    prefix += g;
  }
  if (s.length - prefix.length < 16) prefix = "";
  return `${prefix}…${s.slice(-4)}`;
}
