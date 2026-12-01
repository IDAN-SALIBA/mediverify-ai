/**
 * Browser client for POST /api/analyze-packaging.
 * Never throws: every outcome, including offline, timeouts and non-JSON proxy errors, comes
 * back as a typed result the UI can render.
 */
import {
  API_ERROR_CODES,
  PACKAGING_UPLOAD_FIELDS,
  USER_ERROR_MESSAGES,
  type ApiErrorCode,
  type ClientErrorCode,
  type DeclaredView,
  type PackagingAnalysisResponseData,
} from "@/lib/api/contracts";

export const CLIENT_REQUEST_TIMEOUT_MS = 75_000;

export interface ClientError {
  code: ClientErrorCode;
  message: string;
  retryable: boolean;
  retryAfterSeconds?: number;
}

export type PackagingRequestResult =
  | { ok: true; data: PackagingAnalysisResponseData; requestId: string }
  | { ok: false; error: ClientError; requestId?: string };

export interface PackagingRequestInput {
  image: Blob;
  productName?: string;
  declaredView?: DeclaredView;
  /** Lets the caller cancel (e.g. when the user picks a different photo). */
  signal?: AbortSignal;
}

function clientError(code: ClientErrorCode, retryable: boolean, retryAfterSeconds?: number): ClientError {
  return {
    code,
    message: USER_ERROR_MESSAGES[code],
    retryable,
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  };
}

function codeForStatus(status: number): ApiErrorCode {
  if (status === 413) return "PAYLOAD_TOO_LARGE";
  if (status === 415) return "UNSUPPORTED_IMAGE";
  if (status === 429) return "RATE_LIMITED";
  if (status === 504) return "AI_TIMEOUT";
  if (status >= 500) return "AI_UNAVAILABLE";
  return "INVALID_REQUEST";
}

function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === "string" && (API_ERROR_CODES as readonly string[]).includes(value);
}

interface RawApiBody {
  ok?: unknown;
  data?: unknown;
  requestId?: unknown;
  error?: { code?: unknown; message?: unknown; retryable?: unknown; retryAfterSeconds?: unknown };
}

export async function requestPackagingAnalysis(input: PackagingRequestInput): Promise<PackagingRequestResult> {
  const form = new FormData();
  form.append(PACKAGING_UPLOAD_FIELDS.image, input.image, "packaging.jpg");
  if (input.productName?.trim()) form.append(PACKAGING_UPLOAD_FIELDS.productName, input.productName.trim());
  if (input.declaredView) form.append(PACKAGING_UPLOAD_FIELDS.declaredView, input.declaredView);

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, CLIENT_REQUEST_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  input.signal?.addEventListener("abort", forwardAbort, { once: true });

  try {
    let response: Response;
    try {
      response = await fetch("/api/analyze-packaging", {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
    } catch {
      // A caller-initiated abort also lands here; callers check their own signal and
      // discard the result, so it is reported as a plain network failure.
      return { ok: false, error: clientError(timedOut ? "REQUEST_TIMEOUT" : "NETWORK_ERROR", true) };
    }

    let body: RawApiBody | null = null;
    try {
      body = (await response.json()) as RawApiBody;
    } catch {
      body = null;
    }

    const requestId = typeof body?.requestId === "string" ? body.requestId : undefined;

    if (response.ok && body?.ok === true && body.data) {
      return { ok: true, data: body.data as PackagingAnalysisResponseData, requestId: requestId ?? "" };
    }

    const errorBody = body?.error;
    const code = isApiErrorCode(errorBody?.code) ? errorBody.code : codeForStatus(response.status);
    const retryAfterHeader = Number(response.headers.get("retry-after"));
    const retryAfterSeconds =
      typeof errorBody?.retryAfterSeconds === "number"
        ? errorBody.retryAfterSeconds
        : Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
          ? retryAfterHeader
          : undefined;
    const retryable = typeof errorBody?.retryable === "boolean" ? errorBody.retryable : response.status >= 500;

    return { ok: false, error: clientError(code, retryable, retryAfterSeconds), requestId };
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener("abort", forwardAbort);
  }
}
