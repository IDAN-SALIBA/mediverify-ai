/**
 * Rate limiting for expensive AI endpoints.
 * - Production: Upstash Redis (shared across all serverless instances).
 * - Local development or missing config: in-memory fixed windows (per instance only).
 * Each endpoint combines a short window (burst protection) with a daily cap (cost protection).
 * If Redis is unreachable the limiter fails open and logs, so a Redis outage never blocks
 * people from checking a medicine.
 */
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getServerEnv } from "@/lib/config/env";
import { createLogger, type Logger } from "@/lib/observability/logger";

export interface RateLimitResult {
  success: boolean;
  remaining: number;
  /** Seconds until the most restrictive window resets. 0 when allowed. */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  limit(identifier: string): Promise<RateLimitResult>;
}

export interface WindowRule {
  max: number;
  windowSeconds: number;
}

/* ------------------------------------------------------------------------------------------ */
/* In-memory limiter                                                                           */
/* ------------------------------------------------------------------------------------------ */

interface MemoryWindowState {
  count: number;
  resetAt: number;
}

const MEMORY_SWEEP_THRESHOLD = 10_000;

export function createMemoryRateLimiter(
  rule: WindowRule,
  now: () => number = Date.now,
): RateLimiter {
  const windows = new Map<string, MemoryWindowState>();
  const windowMs = rule.windowSeconds * 1000;

  function sweep(currentTime: number): void {
    for (const [key, state] of windows) {
      if (state.resetAt <= currentTime) windows.delete(key);
    }
  }

  return {
    async limit(identifier) {
      const currentTime = now();
      if (windows.size > MEMORY_SWEEP_THRESHOLD) sweep(currentTime);

      let state = windows.get(identifier);
      if (!state || state.resetAt <= currentTime) {
        state = { count: 0, resetAt: currentTime + windowMs };
        windows.set(identifier, state);
      }

      if (state.count >= rule.max) {
        return {
          success: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((state.resetAt - currentTime) / 1000)),
        };
      }

      state.count += 1;
      return { success: true, remaining: rule.max - state.count, retryAfterSeconds: 0 };
    },
  };
}

/* ------------------------------------------------------------------------------------------ */
/* Upstash limiter                                                                             */
/* ------------------------------------------------------------------------------------------ */

function createUpstashRateLimiter(
  redis: Redis,
  rule: WindowRule,
  prefix: string,
  logger: Logger,
): RateLimiter {
  const ratelimit = new Ratelimit({
    redis,
    prefix,
    limiter: Ratelimit.slidingWindow(rule.max, `${rule.windowSeconds} s`),
    analytics: false,
  });

  return {
    async limit(identifier) {
      try {
        const result = await ratelimit.limit(identifier);
        return {
          success: result.success,
          remaining: result.remaining,
          retryAfterSeconds: result.success ? 0 : Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)),
        };
      } catch (error) {
        logger.error("rate_limit.redis_unavailable", { prefix, cause: error });
        return { success: true, remaining: rule.max, retryAfterSeconds: 0 };
      }
    },
  };
}

/* ------------------------------------------------------------------------------------------ */
/* Composition                                                                                 */
/* ------------------------------------------------------------------------------------------ */

/**
 * Applies every limiter in order and stops at the first rejection, so a request rejected by
 * the burst window does not also consume daily quota.
 */
export function combineRateLimiters(limiters: RateLimiter[]): RateLimiter {
  return {
    async limit(identifier) {
      let remaining = Number.POSITIVE_INFINITY;
      for (const limiter of limiters) {
        const result = await limiter.limit(identifier);
        if (!result.success) return result;
        remaining = Math.min(remaining, result.remaining);
      }
      return {
        success: true,
        remaining: Number.isFinite(remaining) ? remaining : 0,
        retryAfterSeconds: 0,
      };
    },
  };
}

let sharedRedis: Redis | null = null;
const limiterCache = new Map<string, RateLimiter>();

function buildLimiter(name: string, rules: Array<{ rule: WindowRule; prefix: string }>): RateLimiter {
  const cached = limiterCache.get(name);
  if (cached) return cached;

  const env = getServerEnv();
  const logger = createLogger({ component: "rate-limit", limiter: name });
  let limiter: RateLimiter;

  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    sharedRedis ??= new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN });
    const redis = sharedRedis;
    limiter = combineRateLimiters(rules.map(({ rule, prefix }) => createUpstashRateLimiter(redis, rule, prefix, logger)));
  } else {
    if (process.env.NODE_ENV === "production") {
      logger.warn("rate_limit.memory_fallback", {
        message: "Upstash is not configured; limits apply per server instance only.",
      });
    }
    limiter = combineRateLimiters(rules.map(({ rule }) => createMemoryRateLimiter(rule)));
  }

  limiterCache.set(name, limiter);
  return limiter;
}

/** Packaging scans: expensive AI calls, so a burst limit plus a daily cap. */
export function getAnalyzeRateLimiter(): RateLimiter {
  const env = getServerEnv();
  return buildLimiter("analyze", [
    { rule: { max: env.RATE_LIMIT_ANALYZE_PER_MINUTE, windowSeconds: 60 }, prefix: "mv:analyze:min" },
    { rule: { max: env.RATE_LIMIT_ANALYZE_PER_DAY, windowSeconds: 86_400 }, prefix: "mv:analyze:day" },
  ]);
}

/** Drug lookups: catalog searches are cheap; this only stops scraping. */
export function getLookupRateLimiter(): RateLimiter {
  const env = getServerEnv();
  return buildLimiter("lookup", [
    { rule: { max: env.RATE_LIMIT_LOOKUP_PER_MINUTE, windowSeconds: 60 }, prefix: "mv:lookup:min" },
  ]);
}

/** AI general drug info: consumed only when the catalog has no answer and the cache misses. */
export function getDrugAiRateLimiter(): RateLimiter {
  const env = getServerEnv();
  return buildLimiter("drug-ai", [
    { rule: { max: env.RATE_LIMIT_DRUG_AI_PER_MINUTE, windowSeconds: 60 }, prefix: "mv:drugai:min" },
    { rule: { max: env.RATE_LIMIT_DRUG_AI_PER_DAY, windowSeconds: 86_400 }, prefix: "mv:drugai:day" },
  ]);
}

/** NAFDAC checks: cheap local lookups, limited only to stop scraping of the register copy. */
export function getNafdacRateLimiter(): RateLimiter {
  const env = getServerEnv();
  return buildLimiter("nafdac", [
    { rule: { max: env.RATE_LIMIT_NAFDAC_PER_MINUTE, windowSeconds: 60 }, prefix: "mv:nafdac:min" },
  ]);
}
