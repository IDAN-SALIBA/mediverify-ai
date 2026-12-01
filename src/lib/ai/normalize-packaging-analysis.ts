/**
 * Deterministic clean-up applied to raw model output BEFORE schema validation.
 *
 * A vision call is slow and costs money, so we do not want to throw away an otherwise good
 * answer over a rule the model bent in a predictable way. Only fixes that make the result
 * more conservative and never invent evidence are allowed here:
 *  - an unusable image keeps no anomalies (we never report findings from a bad photo);
 *  - an unusable image without retake guidance gets standard guidance;
 *  - a reference-knowledge comparison claimed at "high" confidence is lowered to "medium";
 *  - checks are put in the canonical category order so the UI is always stable.
 * Anything else that is wrong (missing fields, unknown enums, missing categories) is left
 * for the schema to reject, which triggers a retry.
 */
import { CHECK_CATEGORIES } from "@/lib/ai/schemas/packaging-analysis";

export const DEFAULT_RETAKE_GUIDANCE =
  "Please retake the photo in good light, hold the phone steady about 15 cm from the pack, and tap the screen on the printed text to focus.";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizePackagingAnalysis(raw: unknown): unknown {
  if (!isObject(raw)) return raw;

  const result: JsonObject = { ...raw };
  const assessment = isObject(result.image_assessment) ? { ...result.image_assessment } : undefined;

  if (assessment) {
    if (assessment.is_usable === false) {
      result.anomalies = [];
      if (typeof assessment.retake_guidance !== "string" || assessment.retake_guidance.trim() === "") {
        assessment.retake_guidance = DEFAULT_RETAKE_GUIDANCE;
      }
    }
    result.image_assessment = assessment;
  }

  if (Array.isArray(result.anomalies)) {
    result.anomalies = result.anomalies.map((anomaly) => {
      if (
        isObject(anomaly) &&
        anomaly.basis === "compared_to_reference_knowledge" &&
        anomaly.confidence === "high"
      ) {
        return { ...anomaly, confidence: "medium" };
      }
      return anomaly;
    });
  }

  if (Array.isArray(result.checks)) {
    const order = new Map<string, number>(CHECK_CATEGORIES.map((category, index) => [category, index]));
    result.checks = [...result.checks].sort((a, b) => {
      const indexA = isObject(a) && typeof a.category === "string" ? order.get(a.category) : undefined;
      const indexB = isObject(b) && typeof b.category === "string" ? order.get(b.category) : undefined;
      return (indexA ?? Number.MAX_SAFE_INTEGER) - (indexB ?? Number.MAX_SAFE_INTEGER);
    });
  }

  return result;
}
