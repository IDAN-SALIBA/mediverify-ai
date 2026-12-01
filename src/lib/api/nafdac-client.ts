/**
 * Browser client for POST /api/validate-nafdac. Never throws; mirrors packaging-client.
 */
import {
  API_ERROR_CODES,
  USER_ERROR_MESSAGES,
  type ApiErrorCode,
  type NafdacCheckRequest,
} from "@/lib/api/contracts";
import type { ClientError } from "@/lib/api/packaging-client";
import type { NafdacCheckResult } from "@/lib/nafdac/types";

const REQUEST_TIMEOUT_MS = 20_000;

export type NafdacRequestResult = { ok: true; data: NafdacCheckResult } | { ok: false; error: ClientError };

function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === "string" && (API_ERROR_CODES as readonly string[]).includes(value);
}

export async function requestNafdacCheck(regNo: string, productName?: string): Promise<NafdacRequestResult> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const payload: NafdacCheckRequest = {
    regNo,
    ...(productName?.trim() ? { productName: productName.trim() } : {}),
  };

  try {
    let response: Response;
    try {
      response = await fetch("/api/validate-nafdac", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch {
      const code = timedOut ? "REQUEST_TIMEOUT" : "NETWORK_ERROR";
      return { ok: false, error: { code, message: USER_ERROR_MESSAGES[code], retryable: true } };
    }

    const body = (await response.json().catch(() => null)) as {
      ok?: boolean;
      data?: NafdacCheckResult;
      error?: { code?: unknown; retryable?: unknown; retryAfterSeconds?: unknown };
    } | null;

    if (response.ok && body?.ok && body.data) return { ok: true, data: body.data };

    const code: ApiErrorCode = isApiErrorCode(body?.error?.code)
      ? body.error.code
      : response.status === 429
        ? "RATE_LIMITED"
        : response.status >= 500
          ? "INTERNAL_ERROR"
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
  }
}
