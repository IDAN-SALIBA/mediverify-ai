/**
 * Second line of defence against AI-generated dosing. The schema has no dosing fields and the
 * prompt forbids dosing, but models do not always comply, so every free-text item is scanned
 * and any item that reads like a dose instruction is removed before it can reach a user.
 *
 * Deliberately over-inclusive: dropping a harmless sentence costs little; showing an
 * unreviewed dose could hurt someone.
 *
 * Pure and dependency-free.
 */
import type { DrugGeneralInfo } from "@/lib/ai/schemas/drug-general-info";

const AMOUNT = String.raw`\d+(?:[.,]\d+)?\s*(?:-|to)?\s*\d*(?:[.,]\d+)?\s*`;
const UNIT = String.raw`(?:mg|mcg|µg|g|grams?|ml|millilit(?:re|er)s?|tablets?|tabs?|caplets?|capsules?|caps?|drops?|teaspoons?|tsp|tablespoons?|puffs?|sachets?|units?|iu)`;

const DOSING_PATTERNS: readonly RegExp[] = [
  // "2 tablets every 6 hours", "500 mg twice daily", "10 ml three times a day"
  new RegExp(
    String.raw`\b${AMOUNT}${UNIT}\b[^.;]{0,40}\b(?:every|daily|a day|per day|each day|times|twice|once|thrice|hourly|hours?|nightly|at night|in the morning|bd|tds|qds|tid|bid|qid)\b`,
    "i",
  ),
  // "take 2", "give one tablet", "use 5 ml"
  /\b(?:take|takes|taking|give|given|use|administer|swallow|chew)\s+(?:\d+|one|two|three|four|half|a|an)\s+(?:\w+\s+)?(?:tablets?|tabs?|caplets?|capsules?|caps?|drops?|teaspoons?|spoons?|sachets?|puffs?|doses?|mg|ml)\b/i,
  // weight-based dosing
  /\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|ml)\s*\/\s*kg\b/i,
  /\bper\s+kg\b/i,
  // maximum amounts
  /\b(?:max(?:imum)?|not (?:more|exceed)|no more than|up to|do not exceed)\b[^.;]{0,30}\b\d+(?:[.,]\d+)?\s*(?:mg|g|grams?|ml|tablets?|capsules?|doses?)\b/i,
  // frequency shorthand: "3 times a day", "every 8 hours", "for 5 days"
  /\b(?:\d+|one|two|three|four)\s+times\s+(?:a|per|each)\s+day\b/i,
  /\bevery\s+\d+\s*(?:-|to)?\s*\d*\s*hours?\b/i,
  /\bfor\s+\d+\s*(?:-|to)?\s*\d*\s*(?:days?|weeks?)\b/i,
];

export function containsDosingInstruction(text: string): boolean {
  return DOSING_PATTERNS.some((pattern) => pattern.test(text));
}

export interface GuardResult {
  info: DrugGeneralInfo;
  removedCount: number;
}

/** Removes dosing-like items from every free-text field except product forms and strengths. */
export function stripDosing(info: DrugGeneralInfo): GuardResult {
  let removedCount = 0;

  const keep = (item: string): boolean => {
    if (containsDosingInstruction(item)) {
      removedCount += 1;
      return false;
    }
    return true;
  };
  const clean = (value: string | null): string | null => (value !== null && !keep(value) ? null : value);

  const guarded: DrugGeneralInfo = {
    ...info,
    matched_name: clean(info.matched_name),
    drug_class: clean(info.drug_class),
    used_for: clean(info.used_for),
    brand_owner: clean(info.brand_owner),
    // Strengths are allowed here, but a dose schedule is not.
    common_forms_and_strengths: info.common_forms_and_strengths.filter(keep),
    packaging_checks: info.packaging_checks.filter(keep),
    important_warnings: info.important_warnings.filter(keep),
    seek_help_if: info.seek_help_if.filter(keep),
    generic_names: info.generic_names.filter(keep),
    suggestions: info.suggestions.filter(keep),
  };

  return { info: guarded, removedCount };
}
