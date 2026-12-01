/**
 * AI general drug information: prompt → forced tool call → schema validation → dosing guard.
 * Text-only, so it is fast and cheap compared with a packaging scan.
 */
import { stripDosing } from "@/lib/ai/dosing-guard";
import { buildDrugInfoUserText, DRUG_GENERAL_INFO_SYSTEM_PROMPT } from "@/lib/ai/prompts/drug-general-info";
import { ProviderError, type StructuredVisionProvider, type StructuredVisionResult } from "@/lib/ai/provider";
import { providerErrorToAppError } from "@/lib/ai/provider-errors";
import {
  DRUG_GENERAL_INFO_TOOL,
  DrugGeneralInfoSchema,
  type DrugGeneralInfo,
} from "@/lib/ai/schemas/drug-general-info";
import { AppError } from "@/lib/http/errors";
import { silentLogger, type Logger } from "@/lib/observability/logger";

const TIME_BUDGET_MS = 30_000;
const MAX_OUTPUT_ATTEMPTS = 2;
const MAX_OUTPUT_TOKENS = 1_500;
const MIN_RETRY_BUDGET_MS = 9_000;

export interface DrugInfoDeps {
  provider: StructuredVisionProvider;
  logger?: Logger;
  now?: () => number;
}

export async function generateDrugGeneralInfo(query: string, deps: DrugInfoDeps): Promise<DrugGeneralInfo> {
  const now = deps.now ?? Date.now;
  const logger = deps.logger ?? silentLogger;
  const deadline = now() + TIME_BUDGET_MS;
  let lastProblem = "No attempt completed.";

  for (let attempt = 1; attempt <= MAX_OUTPUT_ATTEMPTS; attempt += 1) {
    if (attempt > 1 && deadline - now() < MIN_RETRY_BUDGET_MS) break;

    let result: StructuredVisionResult;
    try {
      result = await deps.provider.runStructuredVisionTask({
        systemPrompt: DRUG_GENERAL_INFO_SYSTEM_PROMPT,
        userText: buildDrugInfoUserText(query),
        tool: {
          name: DRUG_GENERAL_INFO_TOOL.name,
          description: DRUG_GENERAL_INFO_TOOL.description,
          inputSchema: DRUG_GENERAL_INFO_TOOL.input_schema,
        },
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        deadline,
      });
    } catch (error) {
      if (error instanceof ProviderError) {
        if (error.kind === "truncated" || error.kind === "no_structured_output") {
          lastProblem = error.message;
          continue;
        }
        throw providerErrorToAppError(error);
      }
      throw error;
    }

    const parsed = DrugGeneralInfoSchema.safeParse(result.output);
    if (!parsed.success) {
      lastProblem = parsed.error.issues
        .slice(0, 5)
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ");
      logger.warn("drug_info.schema_invalid", { attempt, issues: lastProblem });
      continue;
    }

    const guarded = stripDosing(parsed.data);
    if (guarded.removedCount > 0) {
      logger.warn("drug_info.dosing_removed", { removed: guarded.removedCount });
    }
    logger.info("drug_info.generated", {
      recognized: guarded.info.recognized,
      confidence: guarded.info.confidence,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
    });
    return guarded.info;
  }

  throw new AppError("AI_INVALID_OUTPUT", { detail: `Drug info output invalid: ${lastProblem}` });
}
