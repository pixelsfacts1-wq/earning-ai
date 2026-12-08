import { handleGateway } from "@/lib/gateway/handle";

/**
 * Earning AI API gateway (server-to-server). Apps call providers through here with their app
 * token; keys never leave Earning AI. Contract: README "API gateway"; code: src/lib/gateway/*.
 */
// Node.js runtime (the default; cacheComponents forbids the `runtime` option). LLM calls can be slow.
export const maxDuration = 300;

type Ctx = RouteContext<"/api/gateway/v1/[provider]/[[...path]]">;

async function handler(req: Request, ctx: Ctx) {
  const { provider, path } = await ctx.params;
  return handleGateway(req, provider, path);
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
