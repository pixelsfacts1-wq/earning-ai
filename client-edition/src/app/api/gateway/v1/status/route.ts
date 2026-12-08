import { handleStatus } from "@/lib/gateway/handle";

/** GET /api/gateway/v1/status: which providers the calling app can use (no keys). */

export async function GET(req: Request) {
  return handleStatus(req);
}
