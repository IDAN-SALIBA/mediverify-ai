/**
 * Content fingerprint used to bind a pharmacist's approval to the exact text they reviewed.
 *
 * Canonical JSON: object keys sorted recursively, arrays kept in order, no whitespace. The
 * same algorithm is implemented in scripts/review-drugs.mjs; tests/drug-content-hash.test.ts
 * runs both and checks they agree.
 *
 * Server-only (uses node:crypto).
 */
import { createHash } from "node:crypto";

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function contentHash(content: unknown): string {
  return createHash("sha256").update(canonicalJson(content), "utf8").digest("hex");
}

/** Short form printed on review sheets and typed to approve. */
export function contentFingerprint(content: unknown): string {
  return contentHash(content).slice(0, 12);
}
