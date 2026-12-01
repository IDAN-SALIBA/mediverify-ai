import { describe, expect, it } from "vitest";
import { computeEvalMetrics, fieldMatches, renderMetricsMarkdown, type CaseOutcome } from "@/lib/evals/metrics";

const outcomes: CaseOutcome[] = [
  { id: "fake-1", label: "counterfeit", verdict: "high_risk", riskPoints: 60, decisive: true },
  { id: "fake-2", label: "counterfeit", verdict: "suspicious", riskPoints: 21, decisive: false },
  { id: "fake-3", label: "counterfeit", verdict: "no_red_flags", riskPoints: 6, decisive: false },
  { id: "real-1", label: "genuine", verdict: "no_red_flags", riskPoints: 0, decisive: false },
  { id: "real-2", label: "genuine", verdict: "suspicious", riskPoints: 15, decisive: false },
  { id: "real-3", label: "genuine", verdict: "incomplete", riskPoints: 0, decisive: false },
];

describe("computeEvalMetrics", () => {
  const metrics = computeEvalMetrics(outcomes, [
    { field: "nafdacRegNo", expected: "A4-1234", actual: "a4 1234" },
    { field: "nafdacRegNo", expected: "A4-1234", actual: "A4-1284" },
    { field: "batch", expected: "KT0123", actual: "Batch No: KT 0123" },
    { field: "expiry", expected: "02/2027", actual: "EXP FEB 2027" },
    { field: "expiry", expected: "02/2027", actual: null },
  ]);

  it("computes catch rate, specificity and harmful false alarms", () => {
    expect(metrics.sensitivity).toEqual({ numerator: 2, denominator: 3, value: 2 / 3 });
    expect(metrics.specificity).toEqual({ numerator: 2, denominator: 3, value: 2 / 3 });
    expect(metrics.highRiskFalseAlarms.numerator).toBe(0);
    expect(metrics.cases.incomplete).toBe(1);
  });

  it("builds the confusion table and lists misses and false alarms", () => {
    expect(metrics.confusion.counterfeit.high_risk).toBe(1);
    expect(metrics.misses.map((miss) => miss.id)).toEqual(["fake-3"]);
    expect(metrics.falseAlarms.map((alarm) => alarm.id)).toEqual(["real-2"]);
  });

  it("scores transcription with format-tolerant matching", () => {
    expect(metrics.transcription.nafdacRegNo).toMatchObject({ numerator: 1, denominator: 2 });
    expect(metrics.transcription.batch).toMatchObject({ numerator: 1, denominator: 1 });
    expect(metrics.transcription.expiry).toMatchObject({ numerator: 1, denominator: 2 });
  });

  it("sweeps thresholds, always counting decisive findings", () => {
    const at5 = metrics.thresholdSweep.find((point) => point.threshold === 5);
    const at100 = metrics.thresholdSweep.find((point) => point.threshold === 100);
    expect(at5?.sensitivity).toBe(1);
    expect(at100?.sensitivity).toBeCloseTo(1 / 3);
    expect(at100?.specificity).toBe(1);
  });

  it("renders a readable report", () => {
    const markdown = renderMetricsMarkdown(metrics, { model: "test", promptVersion: "1.0.0", date: "2026-11-29" });
    expect(markdown).toContain("67% (2/3)");
    expect(markdown).toContain("`fake-3`");
  });
});

describe("fieldMatches", () => {
  it("rejects missing values and unparseable dates", () => {
    expect(fieldMatches({ field: "batch", expected: "X1", actual: null })).toBe(false);
    expect(fieldMatches({ field: "expiry", expected: "02/2027", actual: "smudged" })).toBe(false);
  });
});
