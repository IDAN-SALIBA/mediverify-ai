/**
 * Registry lookup against a local snapshot of the NAFDAC Greenbook.
 *
 * Why a snapshot rather than querying the Greenbook live on every check:
 *  - The Greenbook has no documented public API; its search is a web form. Building on an
 *    undocumented endpoint would break without warning and may not be permitted.
 *  - A local index answers in microseconds with no extra network cost for users and keeps
 *    working when the government site is slow or down.
 *  - Every result states the snapshot date and links to the official Greenbook, so users
 *    can always confirm against the live source.
 *
 * The snapshot is produced by scripts/import-greenbook.mjs. If no snapshot is present, the
 * registry reports itself unavailable and the check falls back to format rules plus the
 * official link, without failing the request.
 *
 * Note: registration numbers are NOT unique in the Greenbook (the same number can appear on
 * several products), so a lookup returns a list.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { normalizeNrn } from "@/lib/nafdac/format-rules";
import type { RegistryStatus } from "@/lib/nafdac/types";
import { createLogger } from "@/lib/observability/logger";

const nullableText = z
  .string()
  .nullish()
  .transform((value) => (value && value.trim() !== "" ? value.trim() : null));

export const SnapshotRecordSchema = z.object({
  nrn: z.string().trim().min(1),
  productName: z.string().trim().min(1),
  activeIngredients: z.array(z.string().trim().min(1)).default([]),
  strength: nullableText,
  dosageForm: nullableText,
  manufacturer: nullableText,
  applicant: nullableText,
  status: nullableText,
  approvedAt: nullableText,
  expiresAt: nullableText,
  detailUrl: nullableText,
});

export const RegistrySnapshotSchema = z.object({
  source: z.string().min(1),
  sourceUrl: z.string().min(1),
  capturedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}/, "capturedAt must be an ISO date"),
  records: z.array(SnapshotRecordSchema),
});

export type RegistrySnapshot = z.infer<typeof RegistrySnapshotSchema>;

export interface RegistryRecord {
  nrn: string;
  productName: string;
  activeIngredients: string[];
  strength: string | null;
  dosageForm: string | null;
  manufacturer: string | null;
  applicant: string | null;
  status: RegistryStatus;
  approvedAt: string | null;
  expiresAt: string | null;
  detailUrl: string | null;
}

export type RegistryLookupResult =
  | { available: false }
  | { available: true; capturedAt: string; records: RegistryRecord[] };

export interface Registry {
  readonly available: boolean;
  lookup(normalizedNrn: string): RegistryLookupResult;
}

function toStatus(value: string | null): RegistryStatus {
  const lower = value?.toLowerCase();
  if (lower === "active") return "active";
  if (lower === "inactive" || lower === "expired" || lower === "suspended" || lower === "cancelled") return "inactive";
  return "unknown";
}

export function createSnapshotRegistry(snapshot: RegistrySnapshot): Registry {
  const index = new Map<string, RegistryRecord[]>();

  for (const raw of snapshot.records) {
    const key = normalizeNrn(raw.nrn) ?? raw.nrn.toUpperCase();
    const record: RegistryRecord = { ...raw, nrn: key, status: toStatus(raw.status) };
    const bucket = index.get(key);
    if (bucket) bucket.push(record);
    else index.set(key, [record]);
  }

  return {
    available: true,
    lookup(normalizedNrn) {
      return { available: true, capturedAt: snapshot.capturedAt, records: index.get(normalizedNrn) ?? [] };
    },
  };
}

export const unavailableRegistry: Registry = {
  available: false,
  lookup: () => ({ available: false }),
};

/** Reads and validates a snapshot file. Returns null when the file does not exist. */
export async function loadSnapshotFile(filePath: string): Promise<RegistrySnapshot | null> {
  let text: string;
  try {
    text = await readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  return RegistrySnapshotSchema.parse(JSON.parse(text));
}

export const DEFAULT_SNAPSHOT_PATH = "data/registry/greenbook-snapshot.json";

let registryPromise: Promise<Registry> | null = null;

/**
 * Loads the snapshot once per server instance. A missing or invalid file is logged and the
 * registry is reported as unavailable; it never fails the user's request.
 */
export function getRegistry(snapshotPath: string = DEFAULT_SNAPSHOT_PATH): Promise<Registry> {
  if (!registryPromise) {
    const logger = createLogger({ component: "nafdac-registry" });
    const absolutePath = path.isAbsolute(snapshotPath) ? snapshotPath : path.join(/*turbopackIgnore: true*/ process.cwd(), snapshotPath);

    registryPromise = loadSnapshotFile(absolutePath)
      .then((snapshot) => {
        if (!snapshot) {
          logger.warn("registry.snapshot_missing", { path: snapshotPath });
          return unavailableRegistry;
        }
        logger.info("registry.snapshot_loaded", { records: snapshot.records.length, capturedAt: snapshot.capturedAt });
        return createSnapshotRegistry(snapshot);
      })
      .catch((error: unknown) => {
        logger.error("registry.snapshot_invalid", { path: snapshotPath, cause: error });
        return unavailableRegistry;
      });
  }
  return registryPromise;
}

/** Test helper. */
export function resetRegistryCache(): void {
  registryPromise = null;
}
