/**
 * Runs once when the server starts. Logs a readiness summary so configuration problems
 * (missing key, missing register snapshot, unapproved drug data) are visible in the deploy
 * logs immediately instead of surfacing on the first user's request.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { buildReadinessReport } = await import("@/lib/ops/readiness");
  const { createLogger } = await import("@/lib/observability/logger");
  const logger = createLogger({ component: "startup" });

  try {
    const report = await buildReadinessReport();
    if (report.warnings.length > 0) logger.warn("startup.readiness", { ...report });
    else logger.info("startup.readiness", { ...report });
  } catch (error) {
    logger.error("startup.readiness_failed", { cause: error });
  }
}
