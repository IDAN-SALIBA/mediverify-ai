/**
 * Provider-neutral contract for "look at an image and answer by calling one tool".
 * The rest of the app depends only on this interface, so switching vision vendors (or adding
 * a cheaper fallback model) means writing one new adapter, not touching routes or scoring.
 */
import type { SupportedImageMediaType } from "@/lib/image/validate-upload";

export interface VisionImageInput {
  mediaType: SupportedImageMediaType;
  base64: string;
}

export interface StructuredToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface StructuredVisionRequest {
  systemPrompt: string;
  userText: string;
  /** Omit for text-only tasks (e.g. general drug information). */
  image?: VisionImageInput;
  tool: StructuredToolSpec;
  /** Upper bound on output tokens; the provider's default applies when omitted. */
  maxOutputTokens?: number;
  /** Absolute deadline (epoch ms). The provider must not start an attempt it cannot finish. */
  deadline: number;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface StructuredVisionResult {
  /** Raw tool arguments. Untrusted until validated against the schema. */
  output: unknown;
  model: string;
  usage: TokenUsage;
  /** Number of HTTP attempts made, including transport retries. */
  attempts: number;
}

export interface StructuredVisionProvider {
  readonly name: string;
  runStructuredVisionTask(request: StructuredVisionRequest): Promise<StructuredVisionResult>;
}

export type ProviderErrorKind =
  | "rate_limited"
  | "overloaded"
  | "server_error"
  | "network"
  | "timeout"
  | "auth"
  | "bad_request"
  | "refused"
  | "truncated"
  | "no_structured_output";

const RETRYABLE_KINDS: ReadonlySet<ProviderErrorKind> = new Set([
  "rate_limited",
  "overloaded",
  "server_error",
  "network",
  "timeout",
]);

export interface ProviderErrorOptions {
  status?: number;
  retryAfterMs?: number;
  cause?: unknown;
}

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status?: number;
  readonly retryAfterMs?: number;

  constructor(kind: ProviderErrorKind, message: string, options: ProviderErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "ProviderError";
    this.kind = kind;
    this.status = options.status;
    this.retryAfterMs = options.retryAfterMs;
  }

  /** Transport-level failures worth retrying with the same request. */
  get retryable(): boolean {
    return RETRYABLE_KINDS.has(this.kind);
  }
}
