import type { ProviderError } from "@/lib/ai/provider";
import { AppError } from "@/lib/http/errors";

/** Maps a provider failure to the API error users see. Shared by every AI-backed feature. */
export function providerErrorToAppError(error: ProviderError): AppError {
  switch (error.kind) {
    case "timeout":
      return new AppError("AI_TIMEOUT", { detail: error.message, cause: error });
    case "rate_limited":
    case "overloaded":
    case "server_error":
    case "network":
      return new AppError("AI_UNAVAILABLE", { detail: error.message, cause: error });
    case "auth":
      return new AppError("CONFIG_ERROR", { detail: error.message, cause: error });
    case "bad_request":
      return new AppError("INTERNAL_ERROR", { detail: error.message, cause: error });
    case "refused":
    case "truncated":
    case "no_structured_output":
      return new AppError("AI_INVALID_OUTPUT", { detail: error.message, cause: error });
  }
}
