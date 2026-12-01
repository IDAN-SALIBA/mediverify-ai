/**
 * Readiness report: what is configured and loaded, without exposing any secret. Used by
 * /api/health (uptime monitoring) and logged once at server start (instrumentation.ts).
 * Server-only.
 */
import { getServerEnv, type ServerEnv } from "@/lib/config/env";
import { getDrugCatalog, loadCatalogFromDir } from "@/lib/drugs/catalog";
import { getRegistry } from "@/lib/nafdac/registry";
import path from "node:path";

export interface ReadinessReport {
  status: "ok" | "degraded";
  checks: {
    environment: "ok" | "invalid";
    visionApiKey: "configured" | "missing";
    sharedRateLimits: "upstash" | "in_memory";
    nafdacRegister: "loaded" | "missing";
    drugCatalog: { approved: number; awaitingReview: number; invalidFiles: number };
  };
  warnings: string[];
}

export async function buildReadinessReport(): Promise<ReadinessReport> {
  const warnings: string[] = [];

  let env: ServerEnv;
  try {
    env = getServerEnv();
  } catch {
    return {
      status: "degraded",
      checks: {
        environment: "invalid",
        visionApiKey: "missing",
        sharedRateLimits: "in_memory",
        nafdacRegister: "missing",
        drugCatalog: { approved: 0, awaitingReview: 0, invalidFiles: 0 },
      },
      warnings: ["Server environment variables are invalid. See server logs."],
    };
  }

  const visionApiKey = env.ANTHROPIC_API_KEY ? "configured" : "missing";
  if (visionApiKey === "missing") warnings.push("ANTHROPIC_API_KEY is missing: packaging scans and AI drug info are disabled.");

  const sharedRateLimits = env.UPSTASH_REDIS_REST_URL ? "upstash" : "in_memory";
  if (sharedRateLimits === "in_memory" && process.env.NODE_ENV === "production") {
    warnings.push("Upstash is not configured: rate limits apply per server instance only.");
  }

  const registry = await getRegistry(env.REGISTRY_SNAPSHOT_PATH);
  const nafdacRegister = registry.available ? "loaded" : "missing";
  if (!registry.available) warnings.push("No Greenbook snapshot: NAFDAC checks use format rules only.");

  const directory = path.isAbsolute(env.DRUG_CATALOG_DIR) ? env.DRUG_CATALOG_DIR : path.join(/*turbopackIgnore: true*/ process.cwd(), env.DRUG_CATALOG_DIR);
  const { drugs, problems } = await loadCatalogFromDir(directory);
  const approved = drugs.filter((drug) => drug.review.state === "approved").length;
  if (approved === 0) warnings.push("No pharmacist-approved drug entries: every lookup uses the AI fallback (no dosing).");
  if (problems.length > 0) warnings.push(`${problems.length} drug catalog file(s) are invalid and were skipped.`);
  const stale = drugs.filter((drug) => drug.review.state === "stale").length;
  if (stale > 0) warnings.push(`${stale} drug entr${stale === 1 ? "y was" : "ies were"} edited after approval and need re-review.`);

  // Warm the cached catalog so the first user request is fast.
  await getDrugCatalog({ directory: env.DRUG_CATALOG_DIR, includeUnreviewed: env.DRUG_CATALOG_SHOW_UNREVIEWED });

  return {
    status: visionApiKey === "configured" ? "ok" : "degraded",
    checks: {
      environment: "ok",
      visionApiKey,
      sharedRateLimits,
      nafdacRegister,
      drugCatalog: { approved, awaitingReview: drugs.length - approved, invalidFiles: problems.length },
    },
    warnings,
  };
}
