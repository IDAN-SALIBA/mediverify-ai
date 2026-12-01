/**
 * Drug lookup response types, shared by the API route and the browser. Client-safe.
 */
import type { DrugGeneralInfo } from "@/lib/ai/schemas/drug-general-info";
import type { ReviewState } from "@/lib/drugs/review";
import type { DrugContent } from "@/lib/drugs/schema";

export interface PublicReview {
  state: ReviewState;
  reviewerName: string | null;
  reviewedAt: string | null;
}

export interface CatalogDrug {
  id: string;
  content: DrugContent;
  review: PublicReview;
}

export interface RelatedDrug {
  id: string;
  displayName: string;
  genericName: string;
}

export type DrugLookupResult =
  | { kind: "catalog"; drug: CatalogDrug; related: RelatedDrug[] }
  | { kind: "ai"; info: DrugGeneralInfo; related: RelatedDrug[] }
  | { kind: "not_recognized"; suggestions: string[]; related: RelatedDrug[] };

export const MAX_DRUG_QUERY_LENGTH = 60;
