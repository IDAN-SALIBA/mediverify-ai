/**
 * POST /api/analyze-packaging
 *
 * Accepts multipart/form-data:
 *   image         (required) compressed photo, JPEG/PNG/WebP
 *   productName   (optional) what the user believes the product is
 *   declaredView  (optional) which side of the pack was photographed
 *
 * The image is uploaded as raw binary and base64-encoded here, on the server. Sending base64
 * from the phone would add about 33% to every upload, which costs real money and time on
 * Nigerian mobile data. The photo is held in memory only and never stored.
 */
import { z } from "zod";
import { analyzePackaging } from "@/lib/ai/analyze-packaging";
import { getVisionProvider } from "@/lib/ai/get-provider";
import {
  DECLARED_VIEW_OPTIONS,
  DECLARED_VIEW_VALUES,
  MAX_PRODUCT_NAME_LENGTH,
  MAX_REQUEST_BYTES,
  MAX_UPLOAD_BYTES,
  PACKAGING_UPLOAD_FIELDS,
  type PackagingAnalysisResponseData,
} from "@/lib/api/contracts";
import { getClientIp } from "@/lib/http/client-ip";
import { AppError, errorResponse, successResponse } from "@/lib/http/errors";
import { getAnalyzeRateLimiter } from "@/lib/http/rate-limit";
import { validateImageBytes } from "@/lib/image/validate-upload";
import { createLogger } from "@/lib/observability/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ContextFieldsSchema = z.object({
  productName: z.string().trim().min(1).max(MAX_PRODUCT_NAME_LENGTH).optional(),
  declaredView: z.enum(DECLARED_VIEW_VALUES).optional(),
});

function optionalText(value: FormDataEntryValue | null): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const logger = createLogger({ route: "analyze-packaging", requestId });

  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
      throw new AppError("INVALID_REQUEST", { detail: `Unexpected content-type "${contentType}".` });
    }

    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
      throw new AppError("PAYLOAD_TOO_LARGE", { detail: `content-length ${declaredLength}` });
    }

    const rateLimit = await getAnalyzeRateLimiter().limit(getClientIp(request.headers));
    if (!rateLimit.success) {
      throw new AppError("RATE_LIMITED", { retryAfterSeconds: rateLimit.retryAfterSeconds });
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch (error) {
      throw new AppError("INVALID_REQUEST", { detail: "Body is not valid multipart form data.", cause: error });
    }

    const file = form.get(PACKAGING_UPLOAD_FIELDS.image);
    if (!(file instanceof File)) {
      throw new AppError("INVALID_REQUEST", { detail: "Missing image file." });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new AppError("PAYLOAD_TOO_LARGE", { detail: `image ${file.size} bytes` });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const validation = validateImageBytes(bytes, MAX_UPLOAD_BYTES);
    if (!validation.ok) {
      if (validation.reason === "too_large") throw new AppError("PAYLOAD_TOO_LARGE");
      if (validation.reason === "empty") throw new AppError("INVALID_REQUEST", { detail: "Empty image." });
      throw new AppError("UNSUPPORTED_IMAGE", { detail: `Declared type "${file.type}".` });
    }

    const fields = ContextFieldsSchema.safeParse({
      productName: optionalText(form.get(PACKAGING_UPLOAD_FIELDS.productName)),
      declaredView: optionalText(form.get(PACKAGING_UPLOAD_FIELDS.declaredView)),
    });
    if (!fields.success) {
      throw new AppError("INVALID_REQUEST", { detail: fields.error.issues.map((issue) => issue.message).join("; ") });
    }

    const declaredViewLabel = DECLARED_VIEW_OPTIONS.find(
      (option) => option.value === fields.data.declaredView,
    )?.label;

    const result: PackagingAnalysisResponseData = await analyzePackaging(
      {
        image: { mediaType: validation.mediaType, base64: Buffer.from(bytes).toString("base64") },
        context: { claimedProductName: fields.data.productName, declaredView: declaredViewLabel },
      },
      { provider: getVisionProvider(), logger },
    );

    return successResponse(result, requestId, {
      "x-ratelimit-remaining": String(rateLimit.remaining),
    });
  } catch (error) {
    return errorResponse(error, requestId, logger);
  }
}
