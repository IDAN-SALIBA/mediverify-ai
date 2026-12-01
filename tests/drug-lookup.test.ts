import { describe, expect, it, vi } from "vitest";
import type { DrugGeneralInfo } from "@/lib/ai/schemas/drug-general-info";
import type { DrugCatalog } from "@/lib/drugs/catalog";
import { cacheKeyFor, lookupDrug } from "@/lib/drugs/lookup";
import { TtlCache } from "@/lib/drugs/ttl-cache";
import type { CatalogDrug } from "@/lib/drugs/types";
import { buildDrugContent } from "./fixtures/drug-entry";

const catalogDrug: CatalogDrug = {
  id: "testamol",
  content: buildDrugContent(),
  review: { state: "approved", reviewerName: "Pharm. Test", reviewedAt: "2026-11-29" },
};

const aiInfo: DrugGeneralInfo = {
  recognized: true,
  matched_name: "Ibuprofen",
  generic_names: ["Ibuprofen"],
  drug_class: "NSAID",
  used_for: "Pain and inflammation.",
  common_forms_and_strengths: ["200 mg tablets"],
  brand_owner: null,
  packaging_checks: [],
  important_warnings: [],
  seek_help_if: [],
  suggestions: [],
  confidence: "high",
};

function catalogWith(match: CatalogDrug | null): DrugCatalog {
  return { size: match ? 1 : 0, search: () => ({ match, related: [] }) };
}

function deps(overrides: Partial<Parameters<typeof lookupDrug>[1]> = {}) {
  return {
    catalog: catalogWith(null),
    cache: new TtlCache<DrugGeneralInfo>(10, 60_000),
    consumeAiQuota: vi.fn(async () => ({ success: true, remaining: 9, retryAfterSeconds: 0 })),
    generateGeneralInfo: vi.fn(async () => aiInfo),
    ...overrides,
  };
}

describe("lookupDrug", () => {
  it("answers from the reviewed catalog without calling the AI", async () => {
    const d = deps({ catalog: catalogWith(catalogDrug) });
    const result = await lookupDrug("testamol", d);
    expect(result.kind).toBe("catalog");
    expect(d.generateGeneralInfo).not.toHaveBeenCalled();
    expect(d.consumeAiQuota).not.toHaveBeenCalled();
  });

  it("falls back to AI general info when the catalog has no direct match", async () => {
    const d = deps();
    const result = await lookupDrug("ibuprofen", d);
    expect(result.kind).toBe("ai");
    expect(d.consumeAiQuota).toHaveBeenCalledTimes(1);
  });

  it("caches AI answers so repeat searches are free", async () => {
    const d = deps();
    await lookupDrug("Ibuprofen 200mg", d);
    await lookupDrug("ibuprofen", d);
    expect(d.generateGeneralInfo).toHaveBeenCalledTimes(1);
    expect(d.consumeAiQuota).toHaveBeenCalledTimes(1);
  });

  it("refuses with RATE_LIMITED when the AI quota is used up", async () => {
    const d = deps({ consumeAiQuota: vi.fn(async () => ({ success: false, remaining: 0, retryAfterSeconds: 30 })) });
    await expect(lookupDrug("ibuprofen", d)).rejects.toMatchObject({ code: "RATE_LIMITED", retryAfterSeconds: 30 });
    expect(d.generateGeneralInfo).not.toHaveBeenCalled();
  });

  it("returns suggestions when the AI does not recognise the name", async () => {
    const d = deps({
      generateGeneralInfo: vi.fn(async () => ({ ...aiInfo, recognized: false, matched_name: null, suggestions: ["Ibuprofen"] })),
    });
    const result = await lookupDrug("ibuprofine", d);
    expect(result).toEqual({ kind: "not_recognized", suggestions: ["Ibuprofen"], related: [] });
  });
});

describe("cacheKeyFor", () => {
  it("normalises strengths, forms, case and word order", () => {
    expect(cacheKeyFor("Augmentin 625mg Tablets")).toBe(cacheKeyFor("augmentin"));
    expect(cacheKeyFor("artemether lumefantrine")).toBe(cacheKeyFor("Lumefantrine + Artemether"));
  });
});

describe("TtlCache", () => {
  it("expires entries and evicts the oldest beyond capacity", () => {
    let now = 0;
    const cache = new TtlCache<number>(2, 1_000, () => now);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("c")).toBe(3);
    now = 1_000;
    expect(cache.get("c")).toBeUndefined();
  });
});
