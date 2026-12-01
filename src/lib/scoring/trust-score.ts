/**
 * Trust Score engine: combines every packaging photo analysis and the NAFDAC check into one
 * verdict. Deterministic and explainable: the same evidence always gives the same verdict,
 * and every point is attached to a factor the user can read.
 *
 * The AI never decides the verdict. It only reports evidence (Phase 1 design).
 *
 * Pure and client-safe: runs in the browser as evidence is added, and in tests.
 */
import type { PackagingAnalysis, PackagingAnomaly } from "@/lib/ai/schemas/packaging-analysis";
import { CHECK_CATEGORY_LABELS, PACKAGING_VIEW_LABELS } from "@/content/packaging-labels";
import { normalizeNrn } from "@/lib/nafdac/format-rules";
import { editDistance, tokenizeName, tokensSimilar } from "@/lib/nafdac/name-match";
import type { NafdacCheckResult } from "@/lib/nafdac/types";
import {
  daysUntilExpiry,
  expiryBeforeManufacture,
  formatPackDate,
  isExpired,
  isInFuture,
  parsePackDate,
  samePackDate,
  type PackDate,
} from "@/lib/scoring/pack-dates";
import type {
  EvidenceCoverage,
  FactorImpact,
  FactorSource,
  SourceStatus,
  SourceSummary,
  TrustAlert,
  TrustAssessment,
  TrustFactor,
  Verdict,
  VerdictConfidence,
} from "@/lib/scoring/types";
import {
  BASIS_MULTIPLIER,
  CONFIDENCE_MULTIPLIER,
  EXPIRY_SOON_DAYS,
  FACTOR_POINTS,
  MAJOR_FACTOR_POINTS,
  SEVERITY_POINTS,
  THRESHOLDS,
} from "@/lib/scoring/weights";

export interface TrustInput {
  packaging: PackagingAnalysis[];
  nafdac: NafdacCheckResult | null;
  /** Today's date as YYYY-MM-DD (the user's local date). */
  today: string;
}

interface WorkingFactor extends TrustFactor {
  /** Decisive on its own: forces High Risk. */
  trigger: boolean;
}

function impactFor(points: number, trigger: boolean): FactorImpact {
  if (trigger) return "critical";
  if (points >= MAJOR_FACTOR_POINTS) return "major";
  if (points > 0) return "minor";
  return "info";
}

function riskFactor(
  id: string,
  source: FactorSource,
  points: number,
  title: string,
  detail: string,
  trigger = false,
): WorkingFactor {
  const rounded = Math.round(points);
  return { id, source, impact: impactFor(rounded, trigger), points: rounded, title, detail, trigger };
}

function noteFactor(id: string, source: FactorSource, impact: "positive" | "info", title: string, detail: string): WorkingFactor {
  return { id, source, impact, points: 0, title, detail, trigger: false };
}

/* ------------------------------------------------------------------------------------------ */
/* Packaging                                                                                   */
/* ------------------------------------------------------------------------------------------ */

function isDecisiveAnomaly(anomaly: PackagingAnomaly): boolean {
  return anomaly.severity === "critical" && anomaly.basis === "directly_observed" && anomaly.confidence !== "low";
}

function packagingFactors(usable: PackagingAnalysis[]): WorkingFactor[] {
  const factors: WorkingFactor[] = [];

  usable.forEach((analysis, photoIndex) => {
    const view = PACKAGING_VIEW_LABELS[analysis.packaging_view];

    analysis.anomalies.forEach((anomaly, anomalyIndex) => {
      const points =
        SEVERITY_POINTS[anomaly.severity] * CONFIDENCE_MULTIPLIER[anomaly.confidence] * BASIS_MULTIPLIER[anomaly.basis];
      const basisNote =
        anomaly.basis === "directly_observed" ? "Seen directly on the pack" : "Compared with how the real pack usually looks";
      factors.push(
        riskFactor(
          `packaging-${photoIndex}-${anomalyIndex}`,
          "packaging",
          points,
          `${CHECK_CATEGORY_LABELS[anomaly.category]}: ${anomaly.description}`,
          `${view}, ${anomaly.location}. ${basisNote}, ${anomaly.confidence} confidence.`,
          isDecisiveAnomaly(anomaly),
        ),
      );
    });

    const batchCheck = analysis.regulatory_and_batch.batch_number_locations_compared;
    const anomalyCoversIt = analysis.anomalies.some(
      (anomaly) => anomaly.category === "internal_consistency" && anomaly.severity === "critical",
    );
    if (batchCheck === "mismatch" && !anomalyCoversIt) {
      factors.push(
        riskFactor(
          `packaging-${photoIndex}-batch-mismatch`,
          "packaging",
          SEVERITY_POINTS.critical,
          "Batch numbers don't match on the same pack",
          `${view}: the batch number printed in one place differs from another place on the same pack.`,
          true,
        ),
      );
    } else if (batchCheck === "match") {
      factors.push(
        noteFactor(`packaging-${photoIndex}-batch-match`, "packaging", "positive", "Batch numbers match", `${view}: the batch number is the same everywhere it appears.`),
      );
    }
  });

  const cleanViews = usable.filter((analysis) => analysis.anomalies.length === 0);
  if (cleanViews.length > 0) {
    factors.push(
      noteFactor(
        "packaging-clean-views",
        "packaging",
        "positive",
        `No warning signs on ${cleanViews.length === 1 ? "1 photo" : `${cleanViews.length} photos`}`,
        cleanViews.map((analysis) => PACKAGING_VIEW_LABELS[analysis.packaging_view]).join(", "),
      ),
    );
  }
  return factors;
}

/* ------------------------------------------------------------------------------------------ */
/* Dates                                                                                       */
/* ------------------------------------------------------------------------------------------ */

interface DateReading {
  date: PackDate;
  view: string;
}

function readDates(usable: PackagingAnalysis[], field: "expiry_date" | "manufacturing_date"): DateReading[] {
  const readings: DateReading[] = [];
  for (const analysis of usable) {
    const extracted = analysis.regulatory_and_batch[field];
    if (extracted.legibility !== "clear" && extracted.legibility !== "partial") continue;
    const date = parsePackDate(extracted.value);
    if (date) readings.push({ date, view: PACKAGING_VIEW_LABELS[analysis.packaging_view] });
  }
  return readings;
}

function dateFactors(usable: PackagingAnalysis[], today: string, alerts: TrustAlert[]): WorkingFactor[] {
  const factors: WorkingFactor[] = [];
  const expiries = readDates(usable, "expiry_date");
  const manufactured = readDates(usable, "manufacturing_date");
  const expiryPrinted = usable.some((analysis) => analysis.regulatory_and_batch.expiry_date.value);

  const firstExpiry = expiries[0];
  if (firstExpiry) {
    const differing = expiries.find((reading) => !samePackDate(reading.date, firstExpiry.date));
    if (differing) {
      factors.push(
        riskFactor(
          "dates-expiry-mismatch",
          "dates",
          FACTOR_POINTS.EXPIRY_MISMATCH,
          "Different expiry dates on different parts of the pack",
          `${firstExpiry.view}: ${formatPackDate(firstExpiry.date)}; ${differing.view}: ${formatPackDate(differing.date)}.`,
        ),
      );
    }

    const earliest = expiries.reduce((a, b) => (daysUntilExpiry(a.date, today) <= daysUntilExpiry(b.date, today) ? a : b));
    if (isExpired(earliest.date, today)) {
      alerts.push({
        id: "expired",
        severity: "danger",
        title: "This medicine has expired. Do not use it.",
        detail: `The pack shows an expiry date of ${formatPackDate(earliest.date)}. Expired medicines may not work and can be unsafe, whether genuine or not. Return it to a pharmacy.`,
      });
      // Shown as critical, but adds no risk points: expiry is a safety problem, not evidence of
      // counterfeiting, so it gets its own alert rather than changing the authenticity verdict.
      factors.push({
        id: "dates-expired",
        source: "dates",
        impact: "critical",
        points: 0,
        title: "Expired: do not use",
        detail: `Expiry ${formatPackDate(earliest.date)}.`,
        trigger: false,
      });
    } else {
      const days = daysUntilExpiry(earliest.date, today);
      if (days <= EXPIRY_SOON_DAYS) {
        alerts.push({
          id: "expires_soon",
          severity: "warn",
          title: "This medicine expires soon",
          detail: `Expiry ${formatPackDate(earliest.date)}. Make sure you can finish the course before then.`,
        });
      }
      factors.push(noteFactor("dates-in-date", "dates", "positive", "In date", `Expiry ${formatPackDate(earliest.date)}.`));
    }
  } else if (expiryPrinted) {
    factors.push(
      noteFactor("dates-unreadable", "dates", "info", "Expiry date couldn't be read", "Check the expiry date on the pack yourself."),
    );
  }

  for (const reading of manufactured) {
    if (isInFuture(reading.date, today)) {
      factors.push(
        riskFactor(
          "dates-manufactured-future",
          "dates",
          FACTOR_POINTS.MANUFACTURED_IN_FUTURE,
          "Manufacturing date is in the future",
          `${reading.view}: manufactured ${formatPackDate(reading.date)}, which hasn't happened yet.`,
        ),
      );
      break;
    }
  }

  const firstManufactured = manufactured[0];
  if (firstManufactured && firstExpiry && expiryBeforeManufacture(firstManufactured.date, firstExpiry.date)) {
    factors.push(
      riskFactor(
        "dates-expiry-before-manufacture",
        "dates",
        FACTOR_POINTS.EXPIRY_BEFORE_MANUFACTURE,
        "Expiry date is before the manufacturing date",
        `Manufactured ${formatPackDate(firstManufactured.date)}, expires ${formatPackDate(firstExpiry.date)}.`,
      ),
    );
  }

  return factors;
}

/* ------------------------------------------------------------------------------------------ */
/* Consistency across photos and with the NAFDAC check                                          */
/* ------------------------------------------------------------------------------------------ */

function normaliseBatch(value: string): string {
  return value
    .toUpperCase()
    .replace(/^(?:BATCH|LOT|B\.?\s*NO|BN)\.?\s*(?:NO|NUMBER)?\.?\s*[:#.\-]?\s*/, "")
    .replace(/[\s.\-/]/g, "");
}

function consistencyFactors(usable: PackagingAnalysis[], nafdac: NafdacCheckResult | null): WorkingFactor[] {
  const factors: WorkingFactor[] = [];

  // Batch numbers across photos (box vs blister). Only clearly legible values are compared.
  const batches = usable
    .map((analysis) => ({ analysis, field: analysis.regulatory_and_batch.batch_or_lot_number }))
    .filter(({ field }) => field.legibility === "clear" && field.value)
    .map(({ analysis, field }) => ({ value: normaliseBatch(field.value ?? ""), view: PACKAGING_VIEW_LABELS[analysis.packaging_view] }))
    .filter((batch) => batch.value.length > 0);
  const firstBatch = batches[0];
  const otherBatch = firstBatch && batches.find((batch) => batch.value !== firstBatch.value);
  if (firstBatch && otherBatch) {
    const distance = editDistance(firstBatch.value, otherBatch.value, 2);
    const detail = `${firstBatch.view}: ${firstBatch.value}; ${otherBatch.view}: ${otherBatch.value}.`;
    factors.push(
      distance <= 1
        ? riskFactor(
            "consistency-batch-close",
            "consistency",
            FACTOR_POINTS.BATCH_MISMATCH_POSSIBLE_MISREAD,
            "Batch numbers differ by one character between photos",
            `${detail} This may be a misread. Compare them yourself.`,
          )
        : riskFactor(
            "consistency-batch",
            "consistency",
            SEVERITY_POINTS.critical,
            "Batch numbers don't match between photos",
            `${detail} Genuine packs carry the same batch number on the box and the blister.`,
            true,
          ),
    );
  } else if (batches.length >= 2) {
    factors.push(
      noteFactor("consistency-batch-match", "consistency", "positive", "Same batch number on every photo", firstBatch?.value ?? ""),
    );
  }

  // Product names across photos.
  const names = usable
    .map((analysis) => ({ analysis, field: analysis.product_identification.product_name }))
    .filter(({ field }) => field.legibility === "clear" && field.value)
    .map(({ analysis, field }) => ({ value: field.value ?? "", view: PACKAGING_VIEW_LABELS[analysis.packaging_view] }));
  const firstName = names[0];
  const otherName =
    firstName &&
    names.find((name) => {
      const a = tokenizeName(firstName.value);
      const b = tokenizeName(name.value);
      return a.length > 0 && b.length > 0 && !a.some((token) => b.some((other) => tokensSimilar(token, other)));
    });
  if (firstName && otherName) {
    factors.push(
      riskFactor(
        "consistency-product-name",
        "consistency",
        FACTOR_POINTS.PRODUCT_NAME_MISMATCH,
        "Different product names on different photos",
        `${firstName.view}: "${firstName.value}"; ${otherName.view}: "${otherName.value}". Make sure all photos are of the same pack.`,
      ),
    );
  }

  // Number typed for the NAFDAC check vs number printed on the pack.
  const typed = nafdac?.format.normalized ?? null;
  const printed = usable
    .map((analysis) => analysis.regulatory_and_batch.nafdac_reg_no)
    .filter((field) => field.legibility === "clear" && field.value)
    .map((field) => normalizeNrn(field.value ?? ""))
    .find((value): value is string => value !== null);
  if (typed && printed && typed !== printed) {
    factors.push(
      riskFactor(
        "consistency-nrn",
        "consistency",
        FACTOR_POINTS.TYPED_VS_PRINTED_NRN,
        "The NAFDAC number checked is different from the one printed on the pack",
        `Checked ${typed}, but the photo shows ${printed}. Check the number printed on the pack.`,
      ),
    );
  }

  return factors;
}

/* ------------------------------------------------------------------------------------------ */
/* NAFDAC                                                                                      */
/* ------------------------------------------------------------------------------------------ */

function nafdacFactors(nafdac: NafdacCheckResult | null): WorkingFactor[] {
  if (!nafdac || nafdac.signal === "needs_input") return [];
  const detail = nafdac.reasons[0] ?? nafdac.headline;
  const copiedNumber = nafdac.registry.status === "found" && nafdac.registry.nameComparison === "none";

  switch (nafdac.signal) {
    case "warning":
      return [
        copiedNumber
          ? riskFactor("nafdac-copied", "nafdac", SEVERITY_POINTS.critical, nafdac.headline, detail, true)
          : riskFactor("nafdac-warning", "nafdac", FACTOR_POINTS.NAFDAC_WARNING, nafdac.headline, detail),
      ];
    case "caution":
      return [riskFactor("nafdac-caution", "nafdac", FACTOR_POINTS.NAFDAC_CAUTION, nafdac.headline, detail)];
    case "consistent":
      return [noteFactor("nafdac-consistent", "nafdac", "positive", nafdac.headline, detail)];
    case "inconclusive":
      return [noteFactor("nafdac-inconclusive", "nafdac", "info", nafdac.headline, detail)];
  }
}

/* ------------------------------------------------------------------------------------------ */
/* Assembly                                                                                    */
/* ------------------------------------------------------------------------------------------ */

function sourceStatus(source: FactorSource, factors: WorkingFactor[], checked: boolean): SourceSummary {
  const own = factors.filter((factor) => factor.source === source);
  const points = own.reduce((sum, factor) => sum + factor.points, 0);
  let status: SourceStatus;
  if (own.some((factor) => factor.trigger || factor.impact === "critical" || factor.impact === "major")) status = "serious";
  else if (own.some((factor) => factor.impact === "minor")) status = "concern";
  else if (own.some((factor) => factor.impact === "positive")) status = "clear";
  else if (checked && own.length > 0) status = "unconfirmed";
  else status = checked ? "clear" : "not_checked";
  return { source, status, points };
}

function decideConfidence(
  verdict: Verdict,
  factors: WorkingFactor[],
  riskPoints: number,
  coverage: EvidenceCoverage,
  nafdac: NafdacCheckResult | null,
): VerdictConfidence {
  if (verdict === "incomplete") return "low";
  if (verdict === "high_risk" || verdict === "suspicious") {
    if (factors.some((factor) => factor.trigger)) return "high";
    const threshold = verdict === "high_risk" ? THRESHOLDS.HIGH_RISK : THRESHOLDS.SUSPICIOUS;
    return riskPoints >= threshold * 2 ? "high" : "medium";
  }
  if (coverage.usablePhotos >= 2 && coverage.batchOrExpirySeen && nafdac?.signal === "consistent") return "high";
  if (coverage.nafdacChecked) return "medium";
  return "low";
}

function missingEvidence(coverage: EvidenceCoverage, nafdac: NafdacCheckResult | null): string[] {
  const missing: string[] = [];
  if (coverage.usablePhotos === 0) missing.push("Add a clear photo of the pack.");
  if (coverage.usablePhotos > 0 && !coverage.batchOrExpirySeen) {
    missing.push("Photograph the side that shows the batch number and expiry date.");
  }
  if (coverage.usablePhotos === 1) missing.push("Add a photo of another side, ideally the blister pack or label.");
  if (!coverage.nafdacChecked) missing.push("Check the NAFDAC number printed on the pack.");
  else if (nafdac && (nafdac.registry.status === "not_found" || nafdac.registry.status === "unavailable")) {
    missing.push("Confirm the NAFDAC number on the official NAFDAC Greenbook.");
  }
  return missing;
}

export function assessTrust(input: TrustInput): TrustAssessment {
  const usable = input.packaging.filter((analysis) => analysis.image_assessment.is_usable);
  const alerts: TrustAlert[] = [];

  const factors: WorkingFactor[] = [
    ...packagingFactors(usable),
    ...dateFactors(usable, input.today, alerts),
    ...consistencyFactors(usable, input.nafdac),
    ...nafdacFactors(input.nafdac),
  ];

  const riskPoints = factors.reduce((sum, factor) => sum + factor.points, 0);
  const hasTrigger = factors.some((factor) => factor.trigger);

  const coverage: EvidenceCoverage = {
    photos: input.packaging.length,
    usablePhotos: usable.length,
    viewsSeen: [...new Set(usable.map((analysis) => analysis.packaging_view))],
    batchOrExpirySeen: usable.some((analysis) =>
      [analysis.regulatory_and_batch.batch_or_lot_number, analysis.regulatory_and_batch.expiry_date].some(
        (field) => field.legibility === "clear" || field.legibility === "partial",
      ),
    ),
    nafdacChecked: input.nafdac !== null && input.nafdac.signal !== "needs_input",
    registryMatched: input.nafdac?.signal === "consistent",
  };

  let verdict: Verdict;
  if (hasTrigger || riskPoints >= THRESHOLDS.HIGH_RISK) verdict = "high_risk";
  else if (riskPoints >= THRESHOLDS.SUSPICIOUS) verdict = "suspicious";
  else if (usable.length === 0) verdict = "incomplete";
  else verdict = "no_red_flags";

  const impactOrder: Record<FactorImpact, number> = { critical: 0, major: 1, minor: 2, info: 3, positive: 4 };
  const ordered = [...factors].sort((a, b) => impactOrder[a.impact] - impactOrder[b.impact] || b.points - a.points);

  return {
    verdict,
    confidence: decideConfidence(verdict, factors, riskPoints, coverage, input.nafdac),
    riskPoints,
    factors: ordered.map(({ trigger: _trigger, ...factor }) => factor),
    sources: [
      sourceStatus("packaging", factors, usable.length > 0),
      sourceStatus("nafdac", factors, coverage.nafdacChecked),
      sourceStatus("dates", factors, usable.length > 0),
      sourceStatus("consistency", factors, usable.length > 1 || (coverage.nafdacChecked && usable.length > 0)),
    ],
    alerts,
    coverage,
    missingEvidence: missingEvidence(coverage, input.nafdac),
  };
}
