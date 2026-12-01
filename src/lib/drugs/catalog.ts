/**
 * Loads the drug catalog from data/drugs/*.json, validates every file and applies the review
 * gate. Server-only.
 *
 * Visibility rule: only entries whose approval matches their current content are visible,
 * unless includeUnreviewed is set (local review mode). includeUnreviewed is ignored in
 * production, so a misconfigured deploy can never show unreviewed dosing to the public.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { evaluateReview, type ReviewEvaluation } from "@/lib/drugs/review";
import { DrugEntrySchema, type DrugEntry } from "@/lib/drugs/schema";
import { DIRECT_MATCH_SCORE, searchDrugs } from "@/lib/drugs/search";
import type { CatalogDrug, RelatedDrug } from "@/lib/drugs/types";
import { createLogger, type Logger } from "@/lib/observability/logger";

export interface LoadedDrug {
  entry: DrugEntry;
  review: ReviewEvaluation;
  file: string;
}

export interface CatalogLoadResult {
  drugs: LoadedDrug[];
  problems: string[];
}

export const DEFAULT_CATALOG_DIR = "data/drugs";

export async function loadCatalogFromDir(directory: string): Promise<CatalogLoadResult> {
  const problems: string[] = [];
  const drugs: LoadedDrug[] = [];

  let files: string[];
  try {
    files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { drugs, problems: [`Catalog folder not found: ${directory}`] };
    throw error;
  }

  const seenIds = new Set<string>();
  for (const file of files) {
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(path.join(directory, file), "utf8"));
    } catch (error) {
      problems.push(`${file}: not valid JSON (${(error as Error).message})`);
      continue;
    }

    const parsed = DrugEntrySchema.safeParse(raw);
    if (!parsed.success) {
      problems.push(
        `${file}: ${parsed.error.issues
          .slice(0, 5)
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join("; ")}`,
      );
      continue;
    }

    const entry = parsed.data;
    if (`${entry.id}.json` !== file) {
      problems.push(`${file}: id "${entry.id}" must match the file name.`);
      continue;
    }
    if (seenIds.has(entry.id)) {
      problems.push(`${file}: duplicate id "${entry.id}".`);
      continue;
    }
    seenIds.add(entry.id);

    const rawContent = (raw as { content: unknown }).content;
    drugs.push({ entry, review: evaluateReview(entry, rawContent), file });
  }

  return { drugs, problems };
}

export interface CatalogSearchResult {
  match: CatalogDrug | null;
  related: RelatedDrug[];
}

export interface DrugCatalog {
  readonly size: number;
  search(query: string): CatalogSearchResult;
}

function toCatalogDrug(drug: LoadedDrug): CatalogDrug {
  return {
    id: drug.entry.id,
    content: drug.entry.content,
    review: {
      state: drug.review.state,
      reviewerName: drug.review.reviewerName,
      reviewedAt: drug.review.reviewedAt,
    },
  };
}

function toRelated(drug: LoadedDrug): RelatedDrug {
  return { id: drug.entry.id, displayName: drug.entry.content.displayName, genericName: drug.entry.content.genericName };
}

export function createCatalog(drugs: LoadedDrug[], options: { includeUnreviewed: boolean }): DrugCatalog {
  const visible = drugs.filter((drug) => options.includeUnreviewed || drug.review.state === "approved");
  const searchable = visible.map((drug) => ({ id: drug.entry.id, content: drug.entry.content, loaded: drug }));

  return {
    size: visible.length,
    search(query) {
      const hits = searchDrugs(query, searchable);
      const [top, ...rest] = hits;
      if (top && top.score >= DIRECT_MATCH_SCORE) {
        return { match: toCatalogDrug(top.drug.loaded), related: rest.slice(0, 5).map((hit) => toRelated(hit.drug.loaded)) };
      }
      return { match: null, related: hits.slice(0, 5).map((hit) => toRelated(hit.drug.loaded)) };
    },
  };
}

export interface CatalogOptions {
  directory?: string;
  includeUnreviewed?: boolean;
  logger?: Logger;
}

let catalogPromise: Promise<DrugCatalog> | null = null;

export function getDrugCatalog(options: CatalogOptions = {}): Promise<DrugCatalog> {
  if (!catalogPromise) {
    const logger = options.logger ?? createLogger({ component: "drug-catalog" });
    const directory = options.directory ?? DEFAULT_CATALOG_DIR;
    const absolute = path.isAbsolute(directory) ? directory : path.join(/*turbopackIgnore: true*/ process.cwd(), directory);

    let includeUnreviewed = options.includeUnreviewed ?? false;
    if (includeUnreviewed && process.env.NODE_ENV === "production") {
      logger.error("drug_catalog.unreviewed_blocked_in_production", {
        message: "DRUG_CATALOG_SHOW_UNREVIEWED is ignored in production.",
      });
      includeUnreviewed = false;
    }

    catalogPromise = loadCatalogFromDir(absolute)
      .then(({ drugs, problems }) => {
        for (const problem of problems) logger.error("drug_catalog.invalid_entry", { problem });
        const counts = drugs.reduce<Record<string, number>>((acc, drug) => {
          acc[drug.review.state] = (acc[drug.review.state] ?? 0) + 1;
          return acc;
        }, {});
        logger.info("drug_catalog.loaded", { total: drugs.length, ...counts, includeUnreviewed });
        return createCatalog(drugs, { includeUnreviewed });
      })
      .catch((error: unknown) => {
        logger.error("drug_catalog.load_failed", { cause: error });
        return createCatalog([], { includeUnreviewed: false });
      });
  }
  return catalogPromise;
}

/** Test helper. */
export function resetDrugCatalogCache(): void {
  catalogPromise = null;
}
