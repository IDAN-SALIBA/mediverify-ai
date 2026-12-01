/**
 * Validated server environment. Read lazily so that importing a module never crashes the
 * build; the first request that needs configuration fails with a CONFIG_ERROR instead.
 * Server-only: never import this from a client component.
 */
import { z } from "zod";
import { AppError } from "@/lib/http/errors";

const ServerEnvSchema = z
  .object({
    // Optional here so features that don't use the AI (the NAFDAC check) keep working without
    // a key. getVisionProvider() fails with CONFIG_ERROR if a scan is attempted without one.
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    ANTHROPIC_MODEL: z.string().min(1).default("claude-sonnet-5-5"),
    ANTHROPIC_BASE_URL: z.url().default("https://api.anthropic.com"),
    UPSTASH_REDIS_REST_URL: z.url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
    RATE_LIMIT_ANALYZE_PER_MINUTE: z.coerce.number().int().positive().default(6),
    RATE_LIMIT_ANALYZE_PER_DAY: z.coerce.number().int().positive().default(60),
    RATE_LIMIT_NAFDAC_PER_MINUTE: z.coerce.number().int().positive().default(30),
    REGISTRY_SNAPSHOT_PATH: z.string().min(1).default("data/registry/greenbook-snapshot.json"),
    DRUG_CATALOG_DIR: z.string().min(1).default("data/drugs"),
    // z.coerce.boolean() would treat the string "false" as true, so parse it explicitly.
    DRUG_CATALOG_SHOW_UNREVIEWED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    RATE_LIMIT_LOOKUP_PER_MINUTE: z.coerce.number().int().positive().default(60),
    RATE_LIMIT_DRUG_AI_PER_MINUTE: z.coerce.number().int().positive().default(10),
    RATE_LIMIT_DRUG_AI_PER_DAY: z.coerce.number().int().positive().default(100),
  })
  .refine(
    (env) => Boolean(env.UPSTASH_REDIS_REST_URL) === Boolean(env.UPSTASH_REDIS_REST_TOKEN),
    "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be set together.",
  );

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

let cachedEnv: ServerEnv | null = null;

/** Treats empty strings (common in .env files) as unset. */
function readRawEnv(source: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const raw: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(source)) {
    raw[key] = value === undefined || value.trim() === "" ? undefined : value.trim();
  }
  return raw;
}

export function parseServerEnv(source: NodeJS.ProcessEnv): ServerEnv {
  const result = ServerEnvSchema.safeParse(readRawEnv(source));
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`);
    throw new AppError("CONFIG_ERROR", { detail: `Invalid server environment: ${problems.join("; ")}` });
  }
  return result.data;
}

export function getServerEnv(): ServerEnv {
  if (!cachedEnv) {
    cachedEnv = parseServerEnv(process.env);
  }
  return cachedEnv;
}

/** Test helper: clears the cached environment. */
export function resetServerEnvCache(): void {
  cachedEnv = null;
}
