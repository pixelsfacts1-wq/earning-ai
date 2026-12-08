import "server-only";
import type { IncomingMessage } from "node:http";
import { request } from "node:https";
import { isIP } from "node:net";
import { BlockedHostError, guardedLookup, parsePublicHttpsUrl } from "@/lib/integrations/net";

/**
 * One outbound HTTPS request for the gateway, with the same SSRF guard as connection tests
 * (https only, public addresses only, checked inside the socket's DNS lookup, no redirects
 * followed), but streaming: the response body is handed back as a Node stream so LLM streams
 * reach the app as they arrive. `deadlineMs` covers the whole exchange including the body.
 */

export type UpstreamResponse = {
  status: number;
  headers: Record<string, string>;
  body: IncomingMessage;
  /** Clears the deadline timer (call when the body is fully consumed). */
  done: () => void;
};

export class UpstreamTimeoutError extends Error {
  constructor() {
    super("timeout");
    this.name = "TimeoutError";
  }
}

export function upstreamRequest(opts: {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: Buffer | null;
  deadlineMs: number;
  signal?: AbortSignal;
}): Promise<UpstreamResponse> {
  const url = parsePublicHttpsUrl(opts.url);
  if (!url) return Promise.reject(new BlockedHostError());
  const host = url.hostname.replace(/^\[|\]$/g, "");

  return new Promise<UpstreamResponse>((resolve, reject) => {
    let settled = false;
    const r = request(
      {
        protocol: "https:",
        hostname: host,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method: opts.method,
        headers: {
          ...opts.headers,
          "accept-encoding": "identity",
          ...(opts.body ? { "content-length": String(opts.body.length) } : {}),
        },
        lookup: guardedLookup,
        servername: isIP(host) ? undefined : host,
      },
      (res) => {
        settled = true;
        resolve({
          status: res.statusCode ?? 0,
          headers: Object.fromEntries(
            Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : (v ?? "")]),
          ),
          body: res,
          done: () => clearTimeout(deadline),
        });
      },
    );
    const deadline = setTimeout(() => r.destroy(new UpstreamTimeoutError()), opts.deadlineMs);
    const onAbort = () => r.destroy(new Error("aborted"));
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    r.on("error", (e) => {
      clearTimeout(deadline);
      if (!settled) reject(e);
    });
    r.on("close", () => {
      clearTimeout(deadline);
      opts.signal?.removeEventListener("abort", onAbort);
    });
    if (opts.body) r.write(opts.body);
    r.end();
  });
}

/** Reads at most `max` bytes of a stream as text (for error bodies). */
export async function readCapped(body: IncomingMessage | NodeJS.ReadableStream, max = 64 * 1024): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const c of body as AsyncIterable<Buffer>) {
      size += c.length;
      if (size > max) {
        (body as IncomingMessage).destroy?.();
        break;
      }
      chunks.push(c);
    }
  } catch {
    /* truncated */
  }
  return Buffer.concat(chunks).toString("utf8");
}
