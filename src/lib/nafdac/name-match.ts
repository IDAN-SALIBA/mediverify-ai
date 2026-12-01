/**
 * Compares the product name a user typed (or the vision model read from the pack) with a
 * registry record. Deterministic and explainable: the result is one of four levels, never a
 * score that has to be interpreted.
 *
 * Why it matters: the most common counterfeit pattern NAFDAC reports is a real registration
 * number copied from a DIFFERENT product (Public Alert 023/2026: fake proguanil tablets
 * carrying 04-6433, which belongs to Feroglobin B12). The number checks out on its own, so
 * only comparing names catches it.
 *
 * Pure and dependency-free.
 */

export type NameMatchLevel = "match" | "ingredient_only" | "none" | "not_provided";

export interface NameMatchTarget {
  productName: string;
  activeIngredients: readonly string[];
}

/** Words that describe the form or packaging rather than identify the product. */
const IGNORED_WORDS = new Set([
  "tablet",
  "tablets",
  "tab",
  "tabs",
  "caplet",
  "caplets",
  "capsule",
  "capsules",
  "cap",
  "caps",
  "syrup",
  "suspension",
  "susp",
  "solution",
  "injection",
  "inj",
  "infusion",
  "cream",
  "ointment",
  "gel",
  "drops",
  "powder",
  "sachet",
  "sachets",
  "oral",
  "film",
  "coated",
  "dispersible",
  "chewable",
  "for",
  "and",
  "with",
  "the",
  "usp",
  "bp",
  "ip",
  "ph",
  "eur",
]);

const MIN_TOKEN_LENGTH = 3;

export function tokenizeName(value: string): string[] {
  const tokens = value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(
      (token) =>
        token.length >= MIN_TOKEN_LENGTH &&
        !/^\d/.test(token) &&
        !IGNORED_WORDS.has(token),
    );
  return [...new Set(tokens)];
}

/** Classic edit distance, capped early because only small distances matter here. */
export function editDistance(a: string, b: string, cap = 3): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMinimum = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + cost);
      current.push(value);
      rowMinimum = Math.min(rowMinimum, value);
    }
    if (rowMinimum > cap) return cap + 1;
    previous = current;
  }
  return previous[b.length] ?? cap + 1;
}

/** Tolerates small typos ("augmentine", "coatem") without matching unrelated words. */
export function tokensSimilar(a: string, b: string): boolean {
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length >= 4 && longer.startsWith(shorter)) return true;
  if (shorter.length >= 8) return editDistance(a, b, 2) <= 2;
  if (shorter.length >= 5) return editDistance(a, b, 1) <= 1;
  return false;
}

function anySimilar(left: readonly string[], right: readonly string[]): boolean {
  return left.some((a) => right.some((b) => tokensSimilar(a, b)));
}

export function compareProductName(claimedName: string | undefined, target: NameMatchTarget): NameMatchLevel {
  const claimed = tokenizeName(claimedName ?? "");
  if (claimed.length === 0) return "not_provided";

  const ingredientTokens = tokenizeName(target.activeIngredients.join(" "));
  const productTokens = tokenizeName(target.productName);
  // Brand words are the product-name tokens that are not ingredient names.
  const brandTokens = productTokens.filter((token) => !ingredientTokens.some((ingredient) => tokensSimilar(token, ingredient)));

  if (brandTokens.length > 0 && anySimilar(claimed, brandTokens)) return "match";
  if (brandTokens.length === 0 && anySimilar(claimed, productTokens)) return "match";
  if (anySimilar(claimed, ingredientTokens) || anySimilar(claimed, productTokens)) return "ingredient_only";
  return "none";
}
