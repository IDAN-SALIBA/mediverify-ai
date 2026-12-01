/**
 * GET /api/drug-info?q=<medicine name>
 *
 * Answers from the pharmacist-reviewed catalog when it can; otherwise returns AI-generated
 * general information with no dosing. See src/lib/drugs/lookup.ts.
 */
import { generateDrugGeneralInfo } from "@/lib/ai/drug-general-info";
import { getVisionProvider } from "@/lib/ai/get-provider";
import type { DrugGeneralInfo } from "@/lib/ai/schemas/drug-general-info";
import { getServerEnv } from "@/lib/config/env";
import { getDrugCatalog } from "@/lib/drugs/catalog";
import { lookupDrug } from "@/lib/drugs/lookup";
import { TtlCache } from "@/lib/drugs/ttl-cache";
import { MAX_DRUG_QUERY_LENGTH, type DrugLookupResult } from "@/lib/drugs/types";
import { getClientIp } from "@/lib/http/client-ip";
import { AppError, errorResponse, successResponse } from "@/lib/http/errors";
import { getDrugAiRateLimiter, getLookupRateLimiter } from "@/lib/http/rate-limit";
import { createLogger } from "@/lib/observability/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 40;

const AI_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const aiCache = new TtlCache<DrugGeneralInfo>(500, AI_CACHE_TTL_MS);

export async function GET(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const logger = createLogger({ route: "drug-info", requestId });

  try {
    const query = (new URL(request.url).searchParams.get("q") ?? "").trim();
    if (query.length === 0 || query.length > MAX_DRUG_QUERY_LENGTH) {
      throw new AppError("INVALID_REQUEST", { detail: `Query length ${query.length}.` });
    }

    const clientIp = getClientIp(request.headers);
    const rateLimit = await getLookupRateLimiter().limit(clientIp);
    if (!rateLimit.success) throw new AppError("RATE_LIMITED", { retryAfterSeconds: rateLimit.retryAfterSeconds });

    const env = getServerEnv();
    const catalog = await getDrugCatalog({
      directory: env.DRUG_CATALOG_DIR,
      includeUnreviewed: env.DRUG_CATALOG_SHOW_UNREVIEWED,
    });

    const result: DrugLookupResult = await lookupDrug(query, {
      catalog,
      cache: aiCache,
      consumeAiQuota: () => getDrugAiRateLimiter().limit(clientIp),
      generateGeneralInfo: (q) => generateDrugGeneralInfo(q, { provider: getVisionProvider(), logger }),
    });

    logger.info("drug_info.lookup", { kind: result.kind, related: result.related.length });
    return successResponse(result, requestId);
  } catch (error) {
    return errorResponse(error, requestId, logger);
  }
}
