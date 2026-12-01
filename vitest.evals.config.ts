import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Load .env.local (ANTHROPIC_API_KEY etc.) for the evaluation run. Built into Node 20.12+.
try {
  process.loadEnvFile(".env.local");
} catch {
  // No .env.local: the runner explains what is missing.
}

/**
 * Separate config: evaluations call the real vision API, cost money and take minutes, so
 * they never run as part of `npm test`. Run with `npm run evals`.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["evals/**/*.eval.ts"],
    testTimeout: 60 * 60 * 1000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
