import { AnthropicVisionProvider } from "@/lib/ai/anthropic";
import type { StructuredVisionProvider } from "@/lib/ai/provider";
import { getServerEnv } from "@/lib/config/env";
import { AppError } from "@/lib/http/errors";

let cachedProvider: StructuredVisionProvider | null = null;

/** Returns the configured vision provider (server-only). */
export function getVisionProvider(): StructuredVisionProvider {
  if (!cachedProvider) {
    const env = getServerEnv();
    if (!env.ANTHROPIC_API_KEY) {
      throw new AppError("CONFIG_ERROR", { detail: "ANTHROPIC_API_KEY is not set." });
    }
    cachedProvider = new AnthropicVisionProvider({
      apiKey: env.ANTHROPIC_API_KEY,
      model: env.ANTHROPIC_MODEL,
      baseUrl: env.ANTHROPIC_BASE_URL,
    });
  }
  return cachedProvider;
}
