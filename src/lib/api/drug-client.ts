/**
 * Browser client for GET /api/drug-info. Never throws.
 */
import { API_ERROR_CODES, USER_ERROR_MESSAGES, type ApiErrorCode } from "@/lib/api/contracts";
import type { ClientError } from "@/lib/api/packaging-client";
import type { DrugLookupResult } from "@/lib/drugs/types";

const REQUEST_TIMEOUT_MS = 45_000;

export type DrugRequestResult = { ok: true; data: DrugLookupResult } | { ok: false; error: ClientError };

function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === "string" && (API_ERROR_CODES as readonly string[]).includes(value);
}

export async function requestDrugInfo(query: string, signal?: AbortSignal): Promise<DrugRequestResult> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener("abort", forwardAbort, { once: true });

  try {
    let response: Response;
    try {
      response = await fetch(`/api/drug-info?q=${encodeURIComponent(query)}`, { signal: controller.signal });
    } catch {
      const code = timedOut ? "REQUEST_TIMEOUT" : "NETWORK_ERROR";
      return { ok: false, error: { code, message: USER_ERROR_MESSAGES[code], retryable: true } };
    }

    const body = (await response.json().catch(() => null)) as {
      ok?: boolean;
      data?: DrugLookupResult;
      error?: { code?: unknown; retryable?: unknown; retryAfterSeconds?: unknown };
    } | null;

    if (response.ok && body?.ok && body.data) return { ok: true, data: body.data };

    const code: ApiErrorCode = isApiErrorCode(body?.error?.code)
      ? body.error.code
      : response.status === 429
        ? "RATE_LIMITED"
        : response.status >= 500
          ? "AI_UNAVAILABLE"
          : "INVALID_REQUEST";
    return {
      ok: false,
      error: {
        code,
        message: USER_ERROR_MESSAGES[code],
        retryable: typeof body?.error?.retryable === "boolean" ? body.error.retryable : response.status >= 500,
        ...(typeof body?.error?.retryAfterSeconds === "number" ? { retryAfterSeconds: body.error.retryAfterSeconds } : {}),
      },
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
}
