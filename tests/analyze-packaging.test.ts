import { describe, expect, it, vi } from "vitest";
import { analyzePackaging } from "@/lib/ai/analyze-packaging";
import {
  ProviderError,
  type StructuredVisionProvider,
  type StructuredVisionRequest,
  type StructuredVisionResult,
} from "@/lib/ai/provider";
import { AppError } from "@/lib/http/errors";
import { buildValidAnalysis } from "./fixtures/packaging-analysis";

const input = {
  image: { mediaType: "image/jpeg" as const, base64: "AAAA" },
  context: { claimedProductName: "Coartem" },
};

function resultFor(output: unknown): StructuredVisionResult {
  return { output, model: "claude-sonnet-5-5", usage: { inputTokens: 1, outputTokens: 1 }, attempts: 1 };
}

function fakeProvider(
  implementation: (request: StructuredVisionRequest) => Promise<StructuredVisionResult>,
): StructuredVisionProvider & { calls: StructuredVisionRequest[] } {
  const calls: StructuredVisionRequest[] = [];
  return {
    name: "fake",
    calls,
    runStructuredVisionTask: vi.fn(async (request: StructuredVisionRequest) => {
      calls.push(request);
      return implementation(request);
    }),
  };
}

describe("analyzePackaging", () => {
  it("returns validated analysis with metadata", async () => {
    const provider = fakeProvider(async () => resultFor(buildValidAnalysis()));
    const result = await analyzePackaging(input, { provider });

    expect(result.analysis.anomalies).toHaveLength(1);
    expect(result.meta.attempts).toBe(1);
    expect(result.meta.promptVersion).toBeTruthy();
    expect(provider.calls[0]?.userText).toContain("product_name: Coartem");
  });

  it("retries once when the first output fails validation", async () => {
    let call = 0;
    const provider = fakeProvider(async () => {
      call += 1;
      return resultFor(call === 1 ? { nonsense: true } : buildValidAnalysis());
    });
    const result = await analyzePackaging(input, { provider });
    expect(result.meta.attempts).toBe(2);
    expect(provider.calls).toHaveLength(2);
  });

  it("throws AI_INVALID_OUTPUT after repeated invalid output", async () => {
    const provider = fakeProvider(async () => resultFor({ nonsense: true }));
    await expect(analyzePackaging(input, { provider })).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(provider.calls).toHaveLength(2);
  });

  it("retries when the model stops without calling the tool", async () => {
    let call = 0;
    const provider = fakeProvider(async () => {
      call += 1;
      if (call === 1) throw new ProviderError("no_structured_output", "no tool");
      return resultFor(buildValidAnalysis());
    });
    const result = await analyzePackaging(input, { provider });
    expect(result.analysis.image_assessment.is_usable).toBe(true);
  });

  it.each([
    ["timeout", "AI_TIMEOUT"],
    ["overloaded", "AI_UNAVAILABLE"],
    ["auth", "CONFIG_ERROR"],
    ["bad_request", "INTERNAL_ERROR"],
  ] as const)("maps provider %s errors to %s", async (kind, code) => {
    const provider = fakeProvider(async () => {
      throw new ProviderError(kind, kind);
    });
    const error = await analyzePackaging(input, { provider }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
  });
});
