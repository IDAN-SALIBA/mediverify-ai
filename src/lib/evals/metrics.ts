/**
 * Evaluation metrics for the packaging pipeline + Trust Score, computed from labelled cases.
 * Pure, so it can be unit tested and reused by any runner.
 *
 * Definitions:
 *  - flagged: verdict is Suspicious or High Risk.
 *  - sensitivity (catch rate): share of COUNTERFEIT cases that were flagged.
 *  - specificity: share of GENUINE cases that were not flagged.
 *  - high-risk false alarms: share of GENUINE cases called High Risk, the most harmful error,
 *    because it tells someone their real medicine is fake.
 *  - Incomplete verdicts are reported separately and count as "not flagged".
 */
import { normalizeNrn } from "@/lib/nafdac/format-rules";
import { parsePackDate, samePackDate } from "@/lib/scoring/pack-dates";
import type { Verdict } from "@/lib/scoring/types";

export type CaseLabel = "genuine" | "counterfeit";

export interface CaseOutcome {
  id: string;
  label: CaseLabel;
  verdict: Verdict;
  riskPoints: number;
  /** True when a decisive finding (High Risk on its own) was present. */
  decisive: boolean;
}

export interface FieldComparison {
  field: "nafdacRegNo" | "batch" | "expiry";
  expected: string;
  actual: string | null;
}

export interface Rate {
  numerator: number;
  denominator: number;
  /** null when the denominator is 0. */
  value: number | null;
}

export interface ThresholdPoint {
  threshold: number;
  sensitivity: number | null;
  specificity: number | null;
}

export interface EvalMetrics {
  cases: { total: number; genuine: number; counterfeit: number; incomplete: number };
  confusion: Record<CaseLabel, Record<Verdict, number>>;
  sensitivity: Rate;
  specificity: Rate;
  highRiskFalseAlarms: Rate;
  transcription: Record<FieldComparison["field"], Rate>;
  thresholdSweep: ThresholdPoint[];
  misses: CaseOutcome[];
  falseAlarms: CaseOutcome[];
}

function rate(numerator: number, denominator: number): Rate {
  return { numerator, denominator, value: denominator === 0 ? null : numerator / denominator };
}

const isFlagged = (verdict: Verdict) => verdict === "suspicious" || verdict === "high_risk";

function normaliseBatch(value: string): string {
  return value.toUpperCase().replace(/^(?:BATCH|LOT)\s*(?:NO|NUMBER)?\.?\s*[:#.\-]?\s*/, "").replace(/[\s.\-/]/g, "");
}

export function fieldMatches(comparison: FieldComparison): boolean {
  if (comparison.actual === null) return false;
  switch (comparison.field) {
    case "nafdacRegNo": {
      const expected = normalizeNrn(comparison.expected);
      return expected !== null && expected === normalizeNrn(comparison.actual);
    }
    case "batch":
      return normaliseBatch(comparison.expected) === normaliseBatch(comparison.actual);
    case "expiry": {
      const expected = parsePackDate(comparison.expected);
      const actual = parsePackDate(comparison.actual);
      return expected !== null && actual !== null && samePackDate(expected, actual);
    }
  }
}

export const SWEEP_THRESHOLDS = [5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100] as const;

export function computeEvalMetrics(outcomes: CaseOutcome[], fields: FieldComparison[]): EvalMetrics {
  const verdicts: Verdict[] = ["no_red_flags", "suspicious", "high_risk", "incomplete"];
  const emptyRow = () => Object.fromEntries(verdicts.map((verdict) => [verdict, 0])) as Record<Verdict, number>;
  const confusion: Record<CaseLabel, Record<Verdict, number>> = { genuine: emptyRow(), counterfeit: emptyRow() };
  for (const outcome of outcomes) confusion[outcome.label][outcome.verdict] += 1;

  const counterfeit = outcomes.filter((outcome) => outcome.label === "counterfeit");
  const genuine = outcomes.filter((outcome) => outcome.label === "genuine");

  const transcription = Object.fromEntries(
    (["nafdacRegNo", "batch", "expiry"] as const).map((field) => {
      const relevant = fields.filter((comparison) => comparison.field === field);
      return [field, rate(relevant.filter(fieldMatches).length, relevant.length)];
    }),
  ) as Record<FieldComparison["field"], Rate>;

  const thresholdSweep = SWEEP_THRESHOLDS.map((threshold) => {
    const flaggedAt = (outcome: CaseOutcome) => outcome.decisive || outcome.riskPoints >= threshold;
    return {
      threshold,
      sensitivity: rate(counterfeit.filter(flaggedAt).length, counterfeit.length).value,
      specificity: rate(genuine.filter((outcome) => !flaggedAt(outcome)).length, genuine.length).value,
    };
  });

  return {
    cases: {
      total: outcomes.length,
      genuine: genuine.length,
      counterfeit: counterfeit.length,
      incomplete: outcomes.filter((outcome) => outcome.verdict === "incomplete").length,
    },
    confusion,
    sensitivity: rate(counterfeit.filter((outcome) => isFlagged(outcome.verdict)).length, counterfeit.length),
    specificity: rate(genuine.filter((outcome) => !isFlagged(outcome.verdict)).length, genuine.length),
    highRiskFalseAlarms: rate(genuine.filter((outcome) => outcome.verdict === "high_risk").length, genuine.length),
    transcription,
    thresholdSweep,
    misses: counterfeit.filter((outcome) => !isFlagged(outcome.verdict)),
    falseAlarms: genuine.filter((outcome) => isFlagged(outcome.verdict)),
  };
}

const percent = (value: number | null) => (value === null ? "n/a" : `${Math.round(value * 100)}%`);
const rateText = (value: Rate) => `${percent(value.value)} (${value.numerator}/${value.denominator})`;

export function renderMetricsMarkdown(metrics: EvalMetrics, meta: { model: string; promptVersion: string; date: string }): string {
  const rows = (["genuine", "counterfeit"] as const)
    .map(
      (label) =>
        `| ${label} | ${metrics.confusion[label].no_red_flags} | ${metrics.confusion[label].suspicious} | ${metrics.confusion[label].high_risk} | ${metrics.confusion[label].incomplete} |`,
    )
    .join("\n");
  const sweep = metrics.thresholdSweep
    .map((point) => `| ${point.threshold} | ${percent(point.sensitivity)} | ${percent(point.specificity)} |`)
    .join("\n");
  const list = (items: CaseOutcome[]) =>
    items.length === 0 ? "- none" : items.map((item) => `- \`${item.id}\`: ${item.verdict}, ${item.riskPoints} pts`).join("\n");

  return `# Packaging evaluation report

- Date: ${meta.date}
- Model: ${meta.model}
- Prompt version: ${meta.promptVersion}
- Cases: ${metrics.cases.total} (${metrics.cases.genuine} genuine, ${metrics.cases.counterfeit} counterfeit, ${metrics.cases.incomplete} incomplete)

## Headline

| Metric | Result |
|---|---|
| Counterfeits caught (sensitivity) | ${rateText(metrics.sensitivity)} |
| Genuine packs not flagged (specificity) | ${rateText(metrics.specificity)} |
| Genuine packs called High Risk | ${rateText(metrics.highRiskFalseAlarms)} |
| NAFDAC number read exactly | ${rateText(metrics.transcription.nafdacRegNo)} |
| Batch number read exactly | ${rateText(metrics.transcription.batch)} |
| Expiry date read exactly | ${rateText(metrics.transcription.expiry)} |

## Verdicts by label

| Label | No red flags | Suspicious | High risk | Incomplete |
|---|---|---|---|---|
${rows}

## Threshold sweep (Suspicious threshold; decisive findings always flag)

| Threshold | Sensitivity | Specificity |
|---|---|---|
${sweep}

## Counterfeits missed

${list(metrics.misses)}

## Genuine packs flagged

${list(metrics.falseAlarms)}
`;
}
