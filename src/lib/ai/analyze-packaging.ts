/**
 * Packaging analysis service: prompt + provider call + normalisation + strict validation.
 * Framework-independent so it can be unit tested with a fake provider.
 */
import { normalizePackagingAnalysis } from "@/lib/ai/normalize-packaging-analysis";
import {
  buildPackagingAnalysisUserText,
  PACKAGING_ANALYZER_PROMPT_VERSION,
  PACKAGING_ANALYZER_SYSTEM_PROMPT,
  type PackagingAnalysisContext,
} from "@/lib/ai/prompts/packaging-analyzer";
import {
  PACKAGING_ANALYSIS_SCHEMA_VERSION,
  PACKAGING_ANALYSIS_TOOL,
  parsePackagingAnalysis,
} from "@/lib/ai/schemas/packaging-analysis";
import {
  ProviderError,
  type StructuredVisionProvider,
  type StructuredVisionResult,
  type VisionImageInput,
} from "@/lib/ai/provider";
import { providerErrorToAppError } from "@/lib/ai/provider-errors";
import type { PackagingAnalysisResponseData } from "@/lib/api/contracts";
import { AppError } from "@/lib/http/errors";
import { silentLogger, type Logger } from "@/lib/observability/logger";

/** Total server time budget; kept below the route's 60 s maxDuration. */
export const ANALYSIS_TIME_BUDGET_MS = 50_000;
/** One retry when the model's answer fails validation. */
export const MAX_OUTPUT_ATTEMPTS = 2;
const MIN_RETRY_BUDGET_MS = 10_000;

const OUTPUT_RETRYABLE_KINDS = new Set(["truncated", "no_structured_output"]);

export interface AnalyzePackagingInput {
  image: VisionImageInput;
  context: PackagingAnalysisContext;
}

export interface AnalyzePackagingDeps {
  provider: StructuredVisionProvider;
  logger?: Logger;
  now?: () => number;
}

export interface AnalyzePackagingOptions {
  timeBudgetMs?: number;
}

export async function analyzePackaging(
  input: AnalyzePackagingInput,
  deps: AnalyzePackagingDeps,
  options: AnalyzePackagingOptions = {},
): Promise<PackagingAnalysisResponseData> {
  const now = deps.now ?? Date.now;
  const logger = deps.logger ?? silentLogger;
  const startedAt = now();
  const deadline = startedAt + (options.timeBudgetMs ?? ANALYSIS_TIME_BUDGET_MS);
  const userText = buildPackagingAnalysisUserText(input.context);

  let totalAttempts = 0;
  let lastProblem = "No attempt completed.";

  for (let attempt = 1; attempt <= MAX_OUTPUT_ATTEMPTS; attempt += 1) {
    if (attempt > 1 && deadline - now() < MIN_RETRY_BUDGET_MS) break;

    let result: StructuredVisionResult;
    try {
      result = await deps.provider.runStructuredVisionTask({
        systemPrompt: PACKAGING_ANALYZER_SYSTEM_PROMPT,
        userText,
        image: input.image,
        tool: {
          name: PACKAGING_ANALYSIS_TOOL.name,
          description: PACKAGING_ANALYSIS_TOOL.description,
          inputSchema: PACKAGING_ANALYSIS_TOOL.input_schema,
        },
        deadline,
      });
    } catch (error) {
      if (error instanceof ProviderError) {
        if (OUTPUT_RETRYABLE_KINDS.has(error.kind)) {
          totalAttempts += 1;
          lastProblem = error.message;
          logger.warn("packaging_analysis.output_unusable", { attempt, kind: error.kind });
          continue;
        }
        throw providerErrorToAppError(error);
      }
      throw error;
    }

    totalAttempts += result.attempts;
    const parsed = parsePackagingAnalysis(normalizePackagingAnalysis(result.output));

    if (parsed.ok) {
      const durationMs = now() - startedAt;
      logger.info("packaging_analysis.completed", {
        model: result.model,
        attempts: totalAttempts,
        durationMs,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        usable: parsed.data.image_assessment.is_usable,
        anomalyCount: parsed.data.anomalies.length,
      });
      return {
        analysis: parsed.data,
        meta: {
          model: result.model,
          promptVersion: PACKAGING_ANALYZER_PROMPT_VERSION,
          schemaVersion: PACKAGING_ANALYSIS_SCHEMA_VERSION,
          attempts: totalAttempts,
          durationMs,
        },
      };
    }

    lastProblem = parsed.issues.slice(0, 10).join("; ");
    logger.warn("packaging_analysis.schema_invalid", { attempt, issues: parsed.issues.slice(0, 10) });
  }

  throw new AppError("AI_INVALID_OUTPUT", { detail: `Model output failed validation: ${lastProblem}` });
}
