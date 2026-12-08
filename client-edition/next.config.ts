import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// Static CSP. All Supabase traffic goes through the Next.js server (no browser Supabase
// client), so the browser only ever talks to 'self'. A nonce-based script-src is not used
// because Cache Components prerenders static shells, which cannot carry a per-request nonce;
// 'unsafe-inline' is therefore required for Next's inline bootstrap scripts.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  ...(isDev
    ? []
    : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Dev logs every Server Function call with its arguments; that would print API keys typed
  // into API Integrations (and other form input) to the terminal.
  logging: { serverFunctions: false },
  turbopack: {
    // This folder sits inside the main Earning AI project; build only this app.
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The marketing landing page is out of scope for now.
  async redirects() {
    return [
      { source: "/", destination: "/login", permanent: false },
      // PIN edition: no access requests (one owner per site); the admin area opens API Integrations.
      { source: "/admin", destination: "/admin/integrations", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
