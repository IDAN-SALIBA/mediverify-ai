import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StructuredVisionProvider } from "@/lib/ai/provider";
import type { RateLimiter } from "@/lib/http/rate-limit";
import { GET } from "@/app/api/drug-info/route";

const { lookupLimiter, aiLimiter, providerMock } = vi.hoisted(() => ({
  lookupLimiter: { limit: vi.fn<RateLimiter["limit"]>() } satisfies RateLimiter,
  aiLimiter: { limit: vi.fn<RateLimiter["limit"]>() } satisfies RateLimiter,
  providerMock: {
    name: "fake",
    runStructuredVisionTask: vi.fn<StructuredVisionProvider["runStructuredVisionTask"]>(),
  } satisfies StructuredVisionProvider,
}));

vi.mock("@/lib/http/rate-limit", () => ({
  getLookupRateLimiter: () => lookupLimiter,
  getDrugAiRateLimiter: () => aiLimiter,
}));
vi.mock("@/lib/ai/get-provider", () => ({ getVisionProvider: () => providerMock }));

const unrecognised = {
  recognized: false,
  matched_name: null,
  generic_names: [],
  drug_class: null,
  used_for: null,
  common_forms_and_strengths: [],
  brand_owner: null,
  packaging_checks: [],
  important_warnings: [],
  seek_help_if: [],
  suggestions: ["Paracetamol"],
  confidence: "low",
};

const get = (query: string) => GET(new Request(`http://localhost/api/drug-info?q=${encodeURIComponent(query)}`));

beforeEach(() => {
  vi.mocked(lookupLimiter.limit).mockResolvedValue({ success: true, remaining: 59, retryAfterSeconds: 0 });
  vi.mocked(aiLimiter.limit).mockResolvedValue({ success: true, remaining: 9, retryAfterSeconds: 0 });
  vi.mocked(providerMock.runStructuredVisionTask).mockResolvedValue({
    output: unrecognised,
    model: "test",
    usage: { inputTokens: 1, outputTokens: 1 },
    attempts: 1,
  });
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("GET /api/drug-info", () => {
  it("never serves the unreviewed seed drafts to the public", async () => {
    const body = await (await get("Paracetamol")).json();
    expect(body.ok).toBe(true);
    expect(body.data.kind).not.toBe("catalog");
    expect(providerMock.runStructuredVisionTask).toHaveBeenCalledTimes(1);
  });

  it("returns suggestions when the name is not recognised", async () => {
    const body = await (await get("paracetamool-xyz")).json();
    expect(body.data).toMatchObject({ kind: "not_recognized", suggestions: ["Paracetamol"] });
  });

  it("validates the query", async () => {
    expect((await get("")).status).toBe(400);
    expect((await get("x".repeat(61))).status).toBe(400);
  });

  it("returns 429 when the lookup limit is reached", async () => {
    vi.mocked(lookupLimiter.limit).mockResolvedValue({ success: false, remaining: 0, retryAfterSeconds: 5 });
    expect((await get("Coartem")).status).toBe(429);
  });
});
