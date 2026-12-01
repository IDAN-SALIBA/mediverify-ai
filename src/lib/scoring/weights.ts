/**
 * Trust Score weights. Kept in one small file so they are easy to audit, discuss with a
 * pharmacist, and later calibrate against the labelled photo set in /evals.
 *
 * How the verdict is reached (see trust-score.ts):
 *  - Each piece of evidence becomes a factor with risk points.
 *  - Some findings are decisive on their own ("critical triggers") and give High Risk
 *    regardless of points, e.g. a clearly misspelt product name or a NAFDAC number that
 *    belongs to a different product.
 *  - Otherwise, total points >= HIGH_RISK gives High Risk, and >= SUSPICIOUS gives Suspicious.
 *  - "No red flags" needs at least one usable photo; with no usable evidence the result is
 *    Incomplete, never reassurance.
 */
import type { ConfidenceValue, EvidenceBasisValue, SeverityValue } from "@/lib/ai/schemas/packaging-analysis";

export const THRESHOLDS = {
  HIGH_RISK: 60,
  SUSPICIOUS: 15,
} as const;

/** Points for one packaging anomaly before confidence and evidence adjustments. */
export const SEVERITY_POINTS: Record<SeverityValue, number> = {
  critical: 60,
  high: 30,
  medium: 15,
  low: 3,
};

export const CONFIDENCE_MULTIPLIER: Record<ConfidenceValue, number> = {
  high: 1,
  medium: 0.7,
  low: 0.4,
};

/** Memory-based comparisons count half: designs change and regional variants exist. */
export const BASIS_MULTIPLIER: Record<EvidenceBasisValue, number> = {
  directly_observed: 1,
  compared_to_reference_knowledge: 0.5,
};

export const FACTOR_POINTS = {
  /** NAFDAC: food/cosmetic series on a medicine, or other strong number warnings. */
  NAFDAC_WARNING: 40,
  /** NAFDAC: inactive/expired registration, unusual format, listed (not registered) product. */
  NAFDAC_CAUTION: 15,
  /** The number typed differs from the number printed on the pack. */
  TYPED_VS_PRINTED_NRN: 25,
  /** Different product names on different photos. */
  PRODUCT_NAME_MISMATCH: 30,
  /** Batch numbers differ between photos, but could be a one-character misread. */
  BATCH_MISMATCH_POSSIBLE_MISREAD: 20,
  /** Different expiry dates on different photos. */
  EXPIRY_MISMATCH: 30,
  /** Manufacturing date later than today. */
  MANUFACTURED_IN_FUTURE: 40,
  /** Expiry date on or before manufacturing date. */
  EXPIRY_BEFORE_MANUFACTURE: 40,
} as const;

/** An impact label is derived from points so the UI wording always matches the maths. */
export const MAJOR_FACTOR_POINTS = 25;

/** Packs expiring within this many days get a heads-up. */
export const EXPIRY_SOON_DAYS = 30;
