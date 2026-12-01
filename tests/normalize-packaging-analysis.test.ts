import { describe, expect, it } from "vitest";
import {
  DEFAULT_RETAKE_GUIDANCE,
  normalizePackagingAnalysis,
} from "@/lib/ai/normalize-packaging-analysis";
import { CHECK_CATEGORIES, parsePackagingAnalysis } from "@/lib/ai/schemas/packaging-analysis";
import { buildUnusableAnalysis, buildValidAnalysis } from "./fixtures/packaging-analysis";

describe("normalizePackagingAnalysis", () => {
  it("drops anomalies from an unusable image so the result validates", () => {
    const raw = { ...buildUnusableAnalysis(), anomalies: buildValidAnalysis().anomalies };
    const normalized = normalizePackagingAnalysis(raw);
    const parsed = parsePackagingAnalysis(normalized);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data.anomalies).toEqual([]);
  });

  it("fills missing retake guidance for an unusable image", () => {
    const raw = buildUnusableAnalysis();
    raw.image_assessment.retake_guidance = null;
    const parsed = parsePackagingAnalysis(normalizePackagingAnalysis(raw));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data.image_assessment.retake_guidance).toBe(DEFAULT_RETAKE_GUIDANCE);
  });

  it("downgrades high-confidence reference comparisons to medium", () => {
    const raw = buildValidAnalysis();
    raw.anomalies = [{ ...raw.anomalies[0]!, basis: "compared_to_reference_knowledge", confidence: "high" }];
    const parsed = parsePackagingAnalysis(normalizePackagingAnalysis(raw));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data.anomalies[0]?.confidence).toBe("medium");
  });

  it("keeps high confidence for directly observed evidence", () => {
    const parsed = parsePackagingAnalysis(normalizePackagingAnalysis(buildValidAnalysis()));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data.anomalies[0]?.confidence).toBe("high");
  });

  it("sorts checks into canonical order", () => {
    const raw = buildValidAnalysis();
    raw.checks = [...raw.checks].reverse();
    const parsed = parsePackagingAnalysis(normalizePackagingAnalysis(raw));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data.checks.map((check) => check.category)).toEqual([...CHECK_CATEGORIES]);
  });

  it("does not mutate its input", () => {
    const raw = buildUnusableAnalysis();
    raw.anomalies = buildValidAnalysis().anomalies;
    normalizePackagingAnalysis(raw);
    expect(raw.anomalies).toHaveLength(1);
  });

  it("passes non-object input through unchanged", () => {
    expect(normalizePackagingAnalysis("nonsense")).toBe("nonsense");
    expect(normalizePackagingAnalysis(null)).toBeNull();
  });
});
