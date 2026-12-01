/**
 * Result types for the NAFDAC check, shared by the API route and the browser.
 * Client-safe: no server imports.
 */
import type { NameMatchLevel } from "@/lib/nafdac/name-match";
import type { NrnFormatResult } from "@/lib/nafdac/format-rules";

export const GREENBOOK_URL = "https://greenbook.nafdac.gov.ng/";

export type RegistryStatus = "active" | "inactive" | "unknown";

export interface RegistryMatch {
  productName: string;
  activeIngredients: string[];
  strength: string | null;
  dosageForm: string | null;
  manufacturer: string | null;
  applicant: string | null;
  status: RegistryStatus;
  approvedAt: string | null;
  expiresAt: string | null;
  /** True when expiresAt is before today; null when no expiry date is recorded. */
  registrationExpired: boolean | null;
  detailUrl: string | null;
  nameMatch: NameMatchLevel;
}

export type RegistryCheck =
  | { status: "unavailable" }
  | { status: "skipped" }
  | { status: "not_found"; capturedAt: string }
  | { status: "found"; capturedAt: string; matches: RegistryMatch[]; nameComparison: NameMatchLevel };

/**
 * How this check bears on authenticity, for the user now and for the Trust Score later.
 * - consistent: registered to a product whose name matches, active and in date.
 * - inconclusive: nothing alarming, but nothing confirmed either.
 * - caution: something needs a closer look (inactive or expired registration, unusual format,
 *   listed rather than registered, veterinary series).
 * - warning: a strong counterfeit pattern (number belongs to a different product, or a
 *   food/cosmetic series on a medicine).
 * - needs_input: the user typed something that is not a NAFDAC number (barcode, date).
 */
export type NafdacSignal = "consistent" | "inconclusive" | "caution" | "warning" | "needs_input";

export interface NafdacCheckResult {
  format: NrnFormatResult;
  registry: RegistryCheck;
  signal: NafdacSignal;
  headline: string;
  reasons: string[];
  nextSteps: string[];
  officialLookupUrl: string;
}
