/**
 * POST /api/validate-nafdac
 * Body (JSON): { "regNo": "A4-1234", "productName"?: "Coartem" }
 *
 * Runs the format rules, looks the number up in the local Greenbook snapshot, compares the
 * product name, and returns a deterministic assessment. No AI is involved, so results are
 * instant, free and identical for identical input.
 */
import { z } from "zod";
import {
  MAX_NAFDAC_REQUEST_BYTES,
  MAX_NRN_INPUT_LENGTH,
  MAX_PRODUCT_NAME_LENGTH,
} from "@/lib/api/contracts";
import { getServerEnv } from "@/lib/config/env";
import { getClientIp } from "@/lib/http/client-ip";
import { AppError, errorResponse, successResponse } from "@/lib/http/errors";
import { getNafdacRateLimiter } from "@/lib/http/rate-limit";
import { assessNafdacNumber } from "@/lib/nafdac/assess";
import { validateNrnFormat } from "@/lib/nafdac/format-rules";
import { getRegistry } from "@/lib/nafdac/registry";
import type { NafdacCheckResult } from "@/lib/nafdac/types";
import { createLogger } from "@/lib/observability/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({
  regNo: z.string().trim().min(1).max(MAX_NRN_INPUT_LENGTH),
  productName: z
    .string()
    .trim()
    .max(MAX_PRODUCT_NAME_LENGTH)
    .optional()
    .transform((value) => (value ? value : undefined)),
});

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const logger = createLogger({ route: "validate-nafdac", requestId });

  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("application/json")) {
      throw new AppError("INVALID_REQUEST", { detail: `Unexpected content-type "${contentType}".` });
    }

    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_NAFDAC_REQUEST_BYTES) {
      throw new AppError("PAYLOAD_TOO_LARGE", { detail: `content-length ${declaredLength}` });
    }

    const rateLimit = await getNafdacRateLimiter().limit(getClientIp(request.headers));
    if (!rateLimit.success) {
      throw new AppError("RATE_LIMITED", { retryAfterSeconds: rateLimit.retryAfterSeconds });
    }

    const text = await request.text();
    if (text.length > MAX_NAFDAC_REQUEST_BYTES) throw new AppError("PAYLOAD_TOO_LARGE");

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (error) {
      throw new AppError("INVALID_REQUEST", { detail: "Body is not valid JSON.", cause: error });
    }

    const body = BodySchema.safeParse(json);
    if (!body.success) {
      throw new AppError("INVALID_REQUEST", { detail: body.error.issues.map((issue) => issue.message).join("; ") });
    }

    const format = validateNrnFormat(body.data.regNo);
    const registry = await getRegistry(getServerEnv().REGISTRY_SNAPSHOT_PATH);
    const lookup = format.normalized ? registry.lookup(format.normalized) : undefined;

    const result: NafdacCheckResult = assessNafdacNumber({
      format,
      lookup,
      productName: body.data.productName,
      today: new Date().toISOString().slice(0, 10),
    });

    logger.info("nafdac_check.completed", {
      verdict: format.verdict,
      registry: result.registry.status,
      signal: result.signal,
    });

    return successResponse(result, requestId);
  } catch (error) {
    return errorResponse(error, requestId, logger);
  }
}
