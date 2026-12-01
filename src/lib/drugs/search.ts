/**
 * Catalog search. Deterministic scoring, reusing the NAFDAC name matcher's tokeniser and typo
 * tolerance so both features read names the same way.
 *
 * Scores:
 *  100 exact name or alias            ("augmentin", "co-amoxiclav")
 *   80 every query word matches a name word
 *   60 some query word matches a name word
 *   40 only the generic/ingredient matches ("amoxicillin" -> Augmentin)
 * Only scores of 60 or more count as "this is the drug"; 40 is shown as related, because an
 * ingredient match (amoxicillin) is not the same medicine (amoxicillin + clavulanic acid).
 */
import type { DrugContent } from "@/lib/drugs/schema";
import { tokenizeName, tokensSimilar } from "@/lib/nafdac/name-match";

export const DIRECT_MATCH_SCORE = 60;

export interface SearchableDrug {
  id: string;
  content: Pick<DrugContent, "displayName" | "aliases" | "genericName" | "activeIngredients">;
}

export interface SearchHit<T extends SearchableDrug> {
  drug: T;
  score: number;
}

function normalizePhrase(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function scoreDrug(query: string, drug: SearchableDrug): number {
  const phrase = normalizePhrase(query);
  if (phrase === "") return 0;

  const names = [drug.content.displayName, ...drug.content.aliases];
  if (names.some((name) => normalizePhrase(name) === phrase)) return 100;

  const queryTokens = tokenizeName(query);
  if (queryTokens.length === 0) return 0;

  const nameTokens = tokenizeName(names.join(" "));
  const matchedName = queryTokens.filter((token) => nameTokens.some((name) => tokensSimilar(token, name)));
  if (matchedName.length === queryTokens.length) return 80;
  if (matchedName.length > 0) return 60;

  const genericTokens = tokenizeName(
    [drug.content.genericName, ...drug.content.activeIngredients.map((ingredient) => ingredient.name)].join(" "),
  );
  if (queryTokens.some((token) => genericTokens.some((generic) => tokensSimilar(token, generic)))) return 40;

  return 0;
}

export function searchDrugs<T extends SearchableDrug>(query: string, drugs: readonly T[]): SearchHit<T>[] {
  return drugs
    .map((drug) => ({ drug, score: scoreDrug(query, drug) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.drug.content.displayName.localeCompare(b.drug.content.displayName));
}
