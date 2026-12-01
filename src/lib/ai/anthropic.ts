/**
 * Anthropic Messages API adapter for structured vision tasks.
 *
 * Uses fetch directly rather than the SDK: this is the only endpoint we call, and owning the
 * request lets us enforce a per-attempt timeout, a global deadline and precise error mapping
 * with zero extra dependencies.
 *
 * The tool is forced with tool_choice, so a successful response always carries the answer as
 * tool arguments instead of free text.
 */
import {
  ProviderError,
  type ProviderErrorKind,
  type StructuredVisionProvider,
  type StructuredVisionRequest,
  type StructuredVisionResult,
} from "@/lib/ai/provider";

const ANTHROPIC_API_VERSION = "2023-06-01";
const DEFAULT_MAX_TOKENS = 4096;
const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_PER_ATTEMPT_TIMEOUT_MS = 30_000;
/** Do not start an attempt with less time than this left before the deadline. */
const MIN_ATTEMPT_MS = 8_000;
const BASE_BACKOFF_MS = 800;
const MAX_BACKOFF_MS = 5_000;

export interface AnthropicProviderConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
  maxTokens?: number;
  maxAttempts?: number;
  perAttemptTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

interface AnthropicContentBlock {
  type: string;
  name?: string;
  input?: unknown;
}

interface AnthropicMessageResponse {
  model?: string;
  stop_reason?: string | null;
  content?: AnthropicContentBlock[];
  usage?: { input_tokens?: number; output_tokens?: number };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headers: Headers): number | undefined {
  const value = headers.get("retry-after");
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : undefined;
}

function kindForStatus(status: number): ProviderErrorKind {
  if (status === 429) return "rate_limited";
  if (status === 529) return "overloaded";
  if (status === 401 || status === 403) return "auth";
  if (status >= 500) return "server_error";
  return "bad_request";
}

export class AnthropicVisionProvider implements StructuredVisionProvider {
  readonly name = "anthropic";

  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly maxTokens: number;
  private readonly maxAttempts: number;
  private readonly perAttemptTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  constructor(config: AnthropicProviderConfig) {
    this.apiKey = config.apiKey;
    this.model = config.model;
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.maxTokens = config.maxTokens ?? DEFAULT_MAX_TOKENS;
    this.maxAttempts = config.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    this.perAttemptTimeoutMs = config.perAttemptTimeoutMs ?? DEFAULT_PER_ATTEMPT_TIMEOUT_MS;
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.sleep = config.sleep ?? defaultSleep;
    this.now = config.now ?? Date.now;
  }

  async runStructuredVisionTask(request: StructuredVisionRequest): Promise<StructuredVisionResult> {
    let lastError: ProviderError | undefined;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      const remaining = request.deadline - this.now();
      if (remaining < MIN_ATTEMPT_MS) break;

      try {
        const result = await this.sendOnce(request, Math.min(this.perAttemptTimeoutMs, remaining));
        return { ...result, attempts: attempt };
      } catch (error) {
        const providerError =
          error instanceof ProviderError
            ? error
            : new ProviderError("network", "Unexpected failure calling the vision API.", { cause: error });
        lastError = providerError;

        if (!providerError.retryable || attempt >= this.maxAttempts) throw providerError;

        const backoff = Math.min(providerError.retryAfterMs ?? BASE_BACKOFF_MS * attempt, MAX_BACKOFF_MS);
        if (request.deadline - this.now() < backoff + MIN_ATTEMPT_MS) throw providerError;
        await this.sleep(backoff);
      }
    }

    throw lastError ?? new ProviderError("timeout", "Not enough time left to call the vision API.");
  }

  private buildBody(request: StructuredVisionRequest): string {
    const content: Array<Record<string, unknown>> = [];
    if (request.image) {
      // Image first, then the instruction text, as recommended for vision prompts.
      content.push({
        type: "image",
        source: { type: "base64", media_type: request.image.mediaType, data: request.image.base64 },
      });
    }
    content.push({ type: "text", text: request.userText });

    return JSON.stringify({
      model: this.model,
      max_tokens: request.maxOutputTokens ?? this.maxTokens,
      system: request.systemPrompt,
      tools: [
        {
          name: request.tool.name,
          description: request.tool.description,
          input_schema: request.tool.inputSchema,
        },
      ],
      tool_choice: { type: "tool", name: request.tool.name },
      messages: [{ role: "user", content }],
    });
  }

  private async sendOnce(
    request: StructuredVisionRequest,
    timeoutMs: number,
  ): Promise<Omit<StructuredVisionResult, "attempts">> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(`${this.baseUrl}/v1/messages`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": this.apiKey,
            "anthropic-version": ANTHROPIC_API_VERSION,
          },
          body: this.buildBody(request),
          signal: controller.signal,
        });
      } catch (error) {
        if (controller.signal.aborted) {
          throw new ProviderError("timeout", `Vision API did not respond within ${timeoutMs} ms.`, { cause: error });
        }
        throw new ProviderError("network", "Could not reach the vision API.", { cause: error });
      }

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        throw new ProviderError(
          kindForStatus(response.status),
          `Vision API returned HTTP ${response.status}: ${errorText.slice(0, 300)}`,
          { status: response.status, retryAfterMs: parseRetryAfterMs(response.headers) },
        );
      }

      let payload: AnthropicMessageResponse;
      try {
        payload = (await response.json()) as AnthropicMessageResponse;
      } catch (error) {
        if (controller.signal.aborted) {
          throw new ProviderError("timeout", "Vision API response was cut off by the timeout.", { cause: error });
        }
        throw new ProviderError("server_error", "Vision API returned a body that is not JSON.", { cause: error });
      }

      return this.extractResult(payload, request.tool.name);
    } finally {
      clearTimeout(timer);
    }
  }

  private extractResult(
    payload: AnthropicMessageResponse,
    toolName: string,
  ): Omit<StructuredVisionResult, "attempts"> {
    if (payload.stop_reason === "refusal") {
      throw new ProviderError("refused", "The model declined to analyse this image.");
    }
    if (payload.stop_reason === "max_tokens") {
      throw new ProviderError("truncated", "The model ran out of output tokens before finishing.");
    }

    const toolBlock = payload.content?.find((block) => block.type === "tool_use" && block.name === toolName);
    if (!toolBlock || toolBlock.input === undefined) {
      throw new ProviderError("no_structured_output", `The model did not call the ${toolName} tool.`);
    }

    return {
      output: toolBlock.input,
      model: payload.model ?? this.model,
      usage: {
        inputTokens: payload.usage?.input_tokens ?? 0,
        outputTokens: payload.usage?.output_tokens ?? 0,
      },
    };
  }
}
