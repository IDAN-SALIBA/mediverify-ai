/**
 * Turns a stored review record into the state the app acts on.
 *
 * - approved: a pharmacist approved this exact content (fingerprint matches).
 * - stale: it was approved, but the content has changed since, so the approval no longer
 *   counts. Treated exactly like a draft until re-approved.
 * - changes_requested: the pharmacist asked for changes.
 * - draft: never reviewed.
 *
 * Only "approved" entries are ever shown to the public.
 */
import { contentHash } from "@/lib/drugs/content-hash";
import type { DrugEntry } from "@/lib/drugs/schema";

export type ReviewState = "approved" | "stale" | "changes_requested" | "draft";

export interface ReviewEvaluation {
  state: ReviewState;
  reviewerName: string | null;
  reviewedAt: string | null;
  currentHash: string;
}

/**
 * @param rawContent the content exactly as read from the JSON file. The fingerprint is taken
 * from the raw file (as the review CLI does), not the parsed copy, because parsing trims text.
 */
export function evaluateReview(entry: DrugEntry, rawContent: unknown = entry.content): ReviewEvaluation {
  const currentHash = contentHash(rawContent);
  const review = entry.review;

  switch (review.status) {
    case "draft":
      return { state: "draft", reviewerName: null, reviewedAt: null, currentHash };
    case "changes_requested":
      return {
        state: "changes_requested",
        reviewerName: review.reviewer.name,
        reviewedAt: review.reviewedAt,
        currentHash,
      };
    case "approved":
      return {
        state: review.contentHash === currentHash ? "approved" : "stale",
        reviewerName: review.reviewer.name,
        reviewedAt: review.reviewedAt,
        currentHash,
      };
  }
}
