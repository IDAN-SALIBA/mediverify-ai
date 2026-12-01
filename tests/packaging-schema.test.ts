import { describe, expect, it } from "vitest";
import {
  PACKAGING_ANALYSIS_TOOL,
  parsePackagingAnalysis,
} from "@/lib/ai/schemas/packaging-analysis";
import { buildUnusableAnalysis, buildValidAnalysis } from "./fixtures/packaging-analysis";

describe("parsePackagingAnalysis", () => {
  it("accepts a complete, valid analysis", () => {
    expect(parsePackagingAnalysis(buildValidAnalysis()).ok).toBe(true);
  });

  it("accepts a valid unusable-image analysis", () => {
    expect(parsePackagingAnalysis(buildUnusableAnalysis()).ok).toBe(true);
  });

  it("rejects unknown keys (strict objects)", () => {
    const result = parsePackagingAnalysis({ ...buildValidAnalysis(), verdict: "fake" });
    expect(result.ok).toBe(false);
  });

  it("rejects a missing check category", () => {
    const analysis = buildValidAnalysis();
    analysis.checks = analysis.checks.slice(1);
    const result = parsePackagingAnalysis(analysis);
    expect(result.ok).toBe(false);
  });

  it("rejects duplicate check categories", () => {
    const analysis = buildValidAnalysis();
    const first = analysis.checks[0]!;
    analysis.checks = [first, ...analysis.checks.slice(0, -1)];
    const result = parsePackagingAnalysis(analysis);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues.join(" ")).toMatch(/Duplicate|Missing/);
  });

  it("rejects anomalies reported from an unusable image", () => {
    const analysis = buildUnusableAnalysis();
    analysis.anomalies = buildValidAnalysis().anomalies;
    expect(parsePackagingAnalysis(analysis).ok).toBe(false);
  });

  it("requires retake guidance when the image is unusable", () => {
    const analysis = buildUnusableAnalysis();
    analysis.image_assessment.retake_guidance = null;
    expect(parsePackagingAnalysis(analysis).ok).toBe(false);
  });

  it("rejects high confidence for reference-knowledge comparisons", () => {
    const analysis = buildValidAnalysis();
    analysis.anomalies = [{ ...analysis.anomalies[0]!, basis: "compared_to_reference_knowledge", confidence: "high" }];
    expect(parsePackagingAnalysis(analysis).ok).toBe(false);
  });

  it("rejects invalid enum values", () => {
    const analysis = buildValidAnalysis() as unknown as { packaging_view: string };
    analysis.packaging_view = "front";
    expect(parsePackagingAnalysis(analysis).ok).toBe(false);
  });
});

describe("PACKAGING_ANALYSIS_TOOL", () => {
  it("exposes an object JSON Schema without a $schema key", () => {
    const schema = PACKAGING_ANALYSIS_TOOL.input_schema;
    expect(schema.type).toBe("object");
    expect(schema).not.toHaveProperty("$schema");
    expect(schema.required).toEqual(
      expect.arrayContaining(["image_assessment", "checks", "anomalies", "user_summary"]),
    );
  });
});
