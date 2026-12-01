/**
 * GET /api/health: for uptime monitors and post-deploy checks.
 *
 * - Without a token: returns only { status }, with 200 (ok) or 503 (degraded), so the
 *   public cannot learn how the service is configured.
 * - With "Authorization: Bearer <HEALTH_CHECK_TOKEN>": also returns the detailed checks and
 *   warnings. Never includes secrets either way.
 */
import { timingSafeEqual } from "node:crypto";
import { buildReadinessReport } from "@/lib/ops/readiness";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function hasValidToken(request: Request): boolean {
  const expected = process.env.HEALTH_CHECK_TOKEN?.trim();
  if (!expected) return false;
  const header = request.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request): Promise<Response> {
  const report = await buildReadinessReport();
  const body = hasValidToken(request) ? report : { status: report.status };
  return new Response(JSON.stringify(body), {
    status: report.status === "ok" ? 200 : 503,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
