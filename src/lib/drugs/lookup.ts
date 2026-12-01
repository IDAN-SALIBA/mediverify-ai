/**
 * Drug lookup orchestration:
 *  1. Search the pharmacist-reviewed catalog. A direct hit is answered from it (with dosing).
 *  2. Otherwise ask the AI for general information (never dosing), with caching and its own
 *     rate limit, and list any related catalog entries.
 *
 * Framework-independent: dependencies are injected so every branch is unit-testable.
 */
import type { DrugGeneralInfo } from "@/lib/ai/schemas/drug-general-info";
import type { DrugCatalog } from "@/lib/drugs/catalog";
import type { TtlCache } from "@/lib/drugs/ttl-cache";
import type { DrugLookupResult } from "@/lib/drugs/types";
import { AppError } from "@/lib/http/errors";
import type { RateLimitResult } from "@/lib/http/rate-limit";
import { tokenizeName } from "@/lib/nafdac/name-match";

export interface LookupDeps {
  catalog: DrugCatalog;
  generateGeneralInfo: (query: string) => Promise<DrugGeneralInfo>;
  /** Consumes one AI request from the caller's quota. Only called when the AI is needed. */
  consumeAiQuota: () => Promise<RateLimitResult>;
  cache: TtlCache<DrugGeneralInfo>;
}

/** Cache key that treats "Augmentin 625mg" and "augmentin" as the same question. */
export function cacheKeyFor(query: string): string {
  const tokens = tokenizeName(query).sort();
  return tokens.length > 0 ? tokens.join(" ") : query.trim().toLowerCase();
}

export async function lookupDrug(query: string, deps: LookupDeps): Promise<DrugLookupResult> {
  const { match, related } = deps.catalog.search(query);
  if (match) return { kind: "catalog", drug: match, related };

  const key = cacheKeyFor(query);
  let info = deps.cache.get(key);

  if (!info) {
    const quota = await deps.consumeAiQuota();
    if (!quota.success) throw new AppError("RATE_LIMITED", { retryAfterSeconds: quota.retryAfterSeconds });
    info = await deps.generateGeneralInfo(query);
    deps.cache.set(key, info);
  }

  if (!info.recognized) return { kind: "not_recognized", suggestions: info.suggestions, related };
  return { kind: "ai", info, related };
}
