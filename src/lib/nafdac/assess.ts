/**
 * Combines the format check and the registry lookup into one deterministic, explainable
 * result. Pure: the route supplies the lookup result and today's date, so every branch is
 * unit-testable.
 */
import type { NrnFormatResult } from "@/lib/nafdac/format-rules";
import type { NameMatchLevel } from "@/lib/nafdac/name-match";
import { compareProductName } from "@/lib/nafdac/name-match";
import type { RegistryLookupResult } from "@/lib/nafdac/registry";
import {
  GREENBOOK_URL,
  type NafdacCheckResult,
  type NafdacSignal,
  type RegistryCheck,
  type RegistryMatch,
} from "@/lib/nafdac/types";

export const NAFDAC_COMPLAINTS_LINE = "0800-1-NAFDAC (0800-1-623322)";

const MATCH_RANK: Record<NameMatchLevel, number> = {
  match: 3,
  ingredient_only: 2,
  none: 1,
  not_provided: 0,
};

export interface AssessInput {
  format: NrnFormatResult;
  /** Undefined when the format was unreadable and no lookup was attempted. */
  lookup?: RegistryLookupResult;
  productName?: string;
  /** Today's date as YYYY-MM-DD. */
  today: string;
}

function isBefore(date: string | null, today: string): boolean | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) return null;
  return date.slice(0, 10) < today;
}

function buildRegistryCheck(input: AssessInput): RegistryCheck {
  if (!input.lookup) return { status: "skipped" };
  if (!input.lookup.available) return { status: "unavailable" };
  if (input.lookup.records.length === 0) return { status: "not_found", capturedAt: input.lookup.capturedAt };

  const matches: RegistryMatch[] = input.lookup.records.map((record) => ({
    productName: record.productName,
    activeIngredients: record.activeIngredients,
    strength: record.strength,
    dosageForm: record.dosageForm,
    manufacturer: record.manufacturer,
    applicant: record.applicant,
    status: record.status,
    approvedAt: record.approvedAt,
    expiresAt: record.expiresAt,
    registrationExpired: isBefore(record.expiresAt, input.today),
    detailUrl: record.detailUrl,
    nameMatch: compareProductName(input.productName, record),
  }));

  matches.sort((a, b) => MATCH_RANK[b.nameMatch] - MATCH_RANK[a.nameMatch]);
  const nameComparison = matches[0]?.nameMatch ?? "not_provided";

  return { status: "found", capturedAt: input.lookup.capturedAt, matches, nameComparison };
}

function verifyStep(normalized: string | null): string {
  return normalized
    ? `Search ${normalized} on the official NAFDAC Greenbook to confirm the product it belongs to.`
    : "Search the product name on the official NAFDAC Greenbook.";
}

const PHARMACIST_STEP = "Show the pack to a licensed pharmacist before taking the medicine.";
const REPORT_STEP = `Do not take it. Report it to NAFDAC on ${NAFDAC_COMPLAINTS_LINE}, or at the nearest NAFDAC office.`;

function describeMatch(match: RegistryMatch): string {
  const by = match.manufacturer ?? match.applicant;
  return by ? `${match.productName} (${by})` : match.productName;
}

export function assessNafdacNumber(input: AssessInput): NafdacCheckResult {
  const { format } = input;
  const registry = buildRegistryCheck(input);
  const normalized = format.normalized;
  const reasons: string[] = [];
  const nextSteps: string[] = [];
  let signal: NafdacSignal;
  let headline: string;

  const formatCautions = format.findings.filter((f) => f.severity === "caution").map((f) => f.message);
  const formatWarnings = format.findings.filter((f) => f.severity === "warning").map((f) => f.message);

  if (format.looksLike === "barcode" || format.looksLike === "date" || format.looksLike === "empty") {
    return {
      format,
      registry,
      signal: "needs_input",
      headline: "That isn't the NAFDAC number",
      reasons: format.findings.map((f) => f.message),
      nextSteps: ['Look for the short code printed after "NAFDAC Reg. No." on the pack, for example A4-1234.'],
      officialLookupUrl: GREENBOOK_URL,
    };
  }

  if (!normalized) {
    return {
      format,
      registry,
      signal: "caution",
      headline: "This number doesn't look like a NAFDAC number",
      reasons: format.findings.map((f) => f.message),
      nextSteps: [
        "Check you copied every character from the pack exactly.",
        "If the number printed on the pack really looks like this, treat the medicine with suspicion.",
        PHARMACIST_STEP,
      ],
      officialLookupUrl: GREENBOOK_URL,
    };
  }

  if (registry.status === "found") {
    const best = registry.matches[0];
    const owners = registry.matches.map(describeMatch).join("; ");

    if (registry.nameComparison === "none") {
      signal = "warning";
      headline = "This number belongs to a different product";
      reasons.push(
        `In NAFDAC's register, ${normalized} belongs to: ${owners}. That does not match the product name you entered.`,
        "Counterfeiters often print a real NAFDAC number copied from another product.",
      );
      nextSteps.push("Check that you typed the medicine name as printed on the pack.", REPORT_STEP, PHARMACIST_STEP);
    } else if (registry.nameComparison === "not_provided") {
      signal = "inconclusive";
      headline = "Registered: check it's the same product";
      reasons.push(`In NAFDAC's register, ${normalized} belongs to: ${owners}.`);
      nextSteps.push("Make sure the name, strength and manufacturer on your pack match the details below. If they don't, do not take it.");
    } else if (registry.nameComparison === "ingredient_only") {
      signal = "inconclusive";
      headline = "Registered, but the brand name couldn't be confirmed";
      reasons.push(
        `${normalized} is registered to ${owners}. The name you entered matches the active ingredient, but not the brand name.`,
      );
      nextSteps.push("Compare the brand name and manufacturer on your pack with the registered product below.");
    } else {
      const expired = best?.registrationExpired === true;
      const inactive = best?.status === "inactive";
      if (expired || inactive) {
        signal = "caution";
        headline = "Registered product, but the registration is not current";
        reasons.push(
          `${normalized} is registered to ${best ? describeMatch(best) : owners}, but the registration is ${
            inactive ? "marked inactive" : "past its expiry date"
          } in our copy of the register.`,
        );
        nextSteps.push(verifyStep(normalized), PHARMACIST_STEP);
      } else {
        signal = "consistent";
        headline = "Registered to a matching product";
        reasons.push(`${normalized} is registered to ${best ? describeMatch(best) : owners}, which matches the name you entered.`);
        reasons.push("This confirms the number is real. It cannot prove this particular pack is genuine, because real numbers can be copied.");
        nextSteps.push("Check the packaging too, using the photo check.", "Buy medicines only from licensed pharmacies.");
      }
    }

    if (formatWarnings.length > 0 && signal !== "warning") {
      reasons.push(...formatWarnings);
      if (signal === "consistent" || signal === "inconclusive") signal = "caution";
    }
    if (format.isListing) reasons.push(...format.findings.filter((f) => f.code === "listing_suffix").map((f) => f.message));
  } else {
    // Not found, or registry unavailable: judge on format alone, never call it fake.
    if (registry.status === "not_found") {
      headline = "Not found in our copy of the register";
      reasons.push(
        `We couldn't find ${normalized} in our copy of NAFDAC's register. Some genuinely registered products are not listed yet, so this alone does not mean the product is fake.`,
      );
    } else {
      headline = "Number format checked";
      reasons.push("We couldn't search the register right now, so only the number's format was checked.");
    }
    reasons.push(...formatWarnings, ...formatCautions);

    if (formatWarnings.length > 0) signal = "warning";
    else if (format.verdict === "unusual" || formatCautions.length > 0) signal = "caution";
    else signal = "inconclusive";

    nextSteps.push("Check you copied the number exactly from the pack.", verifyStep(normalized), PHARMACIST_STEP);
  }

  return {
    format,
    registry,
    signal,
    headline,
    reasons,
    nextSteps: [...new Set(nextSteps)],
    officialLookupUrl: GREENBOOK_URL,
  };
}
