import type { ApiErrorCode, ApiResponse } from "@/lib/api/contracts";
import { USER_ERROR_MESSAGES } from "@/lib/api/contracts";
import type { Logger } from "@/lib/observability/logger";

interface ErrorDefinition {
  status: number;
  retryable: boolean;
}

const ERROR_DEFINITIONS: Record<ApiErrorCode, ErrorDefinition> = {
  INVALID_REQUEST: { status: 400, retryable: false },
  UNSUPPORTED_IMAGE: { status: 415, retryable: false },
  PAYLOAD_TOO_LARGE: { status: 413, retryable: false },
  RATE_LIMITED: { status: 429, retryable: true },
  AI_UNAVAILABLE: { status: 503, retryable: true },
  AI_TIMEOUT: { status: 504, retryable: true },
  AI_INVALID_OUTPUT: { status: 502, retryable: true },
  CONFIG_ERROR: { status: 500, retryable: false },
  INTERNAL_ERROR: { status: 500, retryable: true },
};

export interface AppErrorOptions {
  /** Internal detail for logs only. Never sent to the client. */
  detail?: string;
  cause?: unknown;
  retryAfterSeconds?: number;
}

export class AppError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly retryable: boolean;
  readonly detail?: string;
  readonly retryAfterSeconds?: number;

  constructor(code: ApiErrorCode, options: AppErrorOptions = {}) {
    super(options.detail ?? code, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "AppError";
    this.code = code;
    this.status = ERROR_DEFINITIONS[code].status;
    this.retryable = ERROR_DEFINITIONS[code].retryable;
    this.detail = options.detail;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export function jsonResponse<T>(body: ApiResponse<T>, status: number, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-request-id": body.requestId,
      ...headers,
    },
  });
}

export function successResponse<T>(data: T, requestId: string, headers: HeadersInit = {}): Response {
  return jsonResponse<T>({ ok: true, data, requestId }, 200, headers);
}

/** Converts any thrown value into a safe JSON error response and logs the internal detail. */
export function errorResponse(error: unknown, requestId: string, logger: Logger): Response {
  const appError = error instanceof AppError ? error : new AppError("INTERNAL_ERROR", { cause: error });

  const logFields = {
    requestId,
    code: appError.code,
    detail: appError.detail,
    cause: appError.cause,
  };
  if (appError.status >= 500) logger.error("request.failed", logFields);
  else logger.warn("request.rejected", logFields);

  const headers: Record<string, string> = {};
  if (appError.retryAfterSeconds !== undefined) {
    headers["retry-after"] = String(appError.retryAfterSeconds);
  }

  return jsonResponse<never>(
    {
      ok: false,
      requestId,
      error: {
        code: appError.code,
        message: USER_ERROR_MESSAGES[appError.code],
        retryable: appError.retryable,
        ...(appError.retryAfterSeconds !== undefined ? { retryAfterSeconds: appError.retryAfterSeconds } : {}),
      },
    },
    appError.status,
    headers,
  );
}
