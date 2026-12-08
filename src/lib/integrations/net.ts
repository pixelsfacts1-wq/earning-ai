import "server-only";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

/**
 * Outbound HTTPS for connection tests, hardened against SSRF:
 *   * https only, no credentials in the URL, no redirects followed (a 3xx is just a status);
 *   * every address a hostname resolves to is checked against private / loopback /
 *     link-local / reserved ranges inside the socket's own DNS lookup, so the address that is
 *     checked is the address that is connected to (no DNS-rebinding window);
 *   * IP-literal hosts are checked the same way before connecting;
 *   * 10 s overall timeout, response bodies capped at 64 KB and never returned to the browser.
 */

export const REQUEST_TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 64 * 1024;

// Separate lists: Node's BlockList matches IPv4 addresses against IPv4-mapped IPv6 rules too.
const blocked4 = new BlockList();
const blocked6 = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked4.addSubnet(net, prefix, "ipv4");
}
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["::ffff:0:0", 96], // IPv4-mapped (checked again as IPv4 below)
  ["64:ff9b::", 96], // NAT64
  ["64:ff9b:1::", 48],
  ["100::", 64], // discard
  ["2001::", 23], // IETF protocol assignments (Teredo, ORCHID …)
  ["2001:db8::", 32], // documentation
  ["2002::", 16], // 6to4
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link-local
  ["fec0::", 10], // site-local (deprecated)
  ["ff00::", 8], // multicast
] as const) {
  blocked6.addSubnet(net, prefix, "ipv6");
}

/** True when the address must never be contacted (private, loopback, link-local, reserved). */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return blocked4.check(address, "ipv4");
  if (family === 6) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
    if (mapped) return true;
    return blocked6.check(address, "ipv6");
  }
  return true; // not an IP: refuse
}

export class BlockedHostError extends Error {
  constructor() {
    super("blocked host");
    this.name = "BlockedHostError";
  }
}

/** Parses and checks a URL: https, no userinfo, a real hostname or a public IP literal. */
export function parsePublicHttpsUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host) return null;
  if (isIP(host)) {
    if (isBlockedAddress(host)) return null;
  } else {
    const lower = host.toLowerCase();
    if (
      lower === "localhost" ||
      lower.endsWith(".localhost") ||
      lower.endsWith(".local") ||
      lower.endsWith(".internal") ||
      !lower.includes(".")
    ) {
      return null;
    }
  }
  return url;
}

/** DNS lookup that refuses to hand back any blocked address. */
export const guardedLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = (Array.isArray(addresses) ? addresses : []) as LookupAddress[];
    if (list.length === 0 || list.some((a) => isBlockedAddress(a.address))) {
      return callback(new BlockedHostError(), "", 0);
    }
    if ((options as { all?: boolean }).all) {
      (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    } else {
      callback(null, list[0].address, list[0].family);
    }
  });
};

export type SafeResponse = { status: number; headers: Record<string, string>; body: string; ms: number };

export type SafeRequest = {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
};

/**
 * Performs one HTTPS request with the guards above. Throws BlockedHostError for refused
 * destinations, or an Error whose name is "TimeoutError" / a Node network error otherwise.
 */
export function safeRequest(req: SafeRequest): Promise<SafeResponse> {
  const url = parsePublicHttpsUrl(req.url);
  if (!url) return Promise.reject(new BlockedHostError());

  return new Promise<SafeResponse>((resolve, reject) => {
    const started = Date.now();
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const r = request(
      {
        protocol: "https:",
        hostname: host,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method: req.method ?? "GET",
        headers: {
          "user-agent": "EarningAI-ConnectionTest/1.0",
          accept: "application/json",
          ...(req.body ? { "content-length": Buffer.byteLength(req.body).toString() } : {}),
          ...req.headers,
        },
        lookup: guardedLookup,
        timeout: REQUEST_TIMEOUT_MS,
        servername: isIP(host) ? undefined : host,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size <= MAX_BODY_BYTES) chunks.push(c);
          else res.destroy();
        });
        const done = () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: Object.fromEntries(
              Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : (v ?? "")]),
            ),
            body: Buffer.concat(chunks).toString("utf8"),
            ms: Date.now() - started,
          });
        res.on("end", done);
        res.on("close", done);
        res.on("error", done);
      },
    );
    const deadline = setTimeout(() => {
      const e = new Error("timeout");
      e.name = "TimeoutError";
      r.destroy(e);
    }, REQUEST_TIMEOUT_MS);
    r.on("timeout", () => {
      const e = new Error("timeout");
      e.name = "TimeoutError";
      r.destroy(e);
    });
    r.on("error", (e) => {
      clearTimeout(deadline);
      reject(e);
    });
    r.on("close", () => clearTimeout(deadline));
    if (req.body) r.write(req.body);
    r.end();
  });
}
