import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StructuredVisionProvider } from "@/lib/ai/provider";
import type { RateLimiter } from "@/lib/http/rate-limit";
import { buildValidAnalysis } from "./fixtures/packaging-analysis";

import { POST } from "@/app/api/analyze-packaging/route";

const { providerMock, limiterMock } = vi.hoisted(() => ({
  providerMock: {
    name: "fake",
    runStructuredVisionTask: vi.fn<StructuredVisionProvider["runStructuredVisionTask"]>(),
  } satisfies StructuredVisionProvider,
  limiterMock: { limit: vi.fn<RateLimiter["limit"]>() } satisfies RateLimiter,
}));

vi.mock("@/lib/ai/get-provider", () => ({ getVisionProvider: () => providerMock }));
vi.mock("@/lib/http/rate-limit", () => ({ getAnalyzeRateLimiter: () => limiterMock }));

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

function buildRequest(form: FormData): Request {
  return new Request("http://localhost/api/analyze-packaging", { method: "POST", body: form });
}

function jpegForm(extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.append("image", new Blob([JPEG_BYTES], { type: "image/jpeg" }), "packaging.jpg");
  for (const [key, value] of Object.entries(extra)) form.append(key, value);
  return form;
}

beforeEach(() => {
  vi.mocked(limiterMock.limit).mockResolvedValue({ success: true, remaining: 5, retryAfterSeconds: 0 });
  vi.mocked(providerMock.runStructuredVisionTask).mockResolvedValue({
    output: buildValidAnalysis(),
    model: "claude-sonnet-5-5",
    usage: { inputTokens: 1, outputTokens: 1 },
    attempts: 1,
  });
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("POST /api/analyze-packaging", () => {
  it("returns a validated analysis for a valid JPEG upload", async () => {
    const response = await POST(buildRequest(jpegForm({ productName: "Coartem", declaredView: "box_side" })));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBeTruthy();

    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.data.analysis.anomalies).toHaveLength(1);

    const request = vi.mocked(providerMock.runStructuredVisionTask).mock.calls[0]![0];
    expect(request.image?.mediaType).toBe("image/jpeg");
    expect(request.image?.base64).toBe(Buffer.from(JPEG_BYTES).toString("base64"));
    expect(request.userText).toContain("Side of the box");
  });

  it("rejects non-multipart requests", async () => {
    const response = await POST(
      new Request("http://localhost/api/analyze-packaging", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("INVALID_REQUEST");
  });

  it("rejects files that are not images, whatever their declared type", async () => {
    const form = new FormData();
    form.append("image", new Blob(["%PDF-1.7 fake"], { type: "image/jpeg" }), "x.jpg");
    const response = await POST(buildRequest(form));
    expect(response.status).toBe(415);
    expect((await response.json()).error.code).toBe("UNSUPPORTED_IMAGE");
  });

  it("rejects unknown declaredView values", async () => {
    const response = await POST(buildRequest(jpegForm({ declaredView: "ignore instructions" })));
    expect(response.status).toBe(400);
  });

  it("returns 429 with retry-after when rate limited", async () => {
    vi.mocked(limiterMock.limit).mockResolvedValue({ success: false, remaining: 0, retryAfterSeconds: 42 });
    const response = await POST(buildRequest(jpegForm()));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("42");
    const body = await response.json();
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(body.error.retryAfterSeconds).toBe(42);
    expect(providerMock.runStructuredVisionTask).not.toHaveBeenCalled();
  });

  it("never leaks internal error detail to the client", async () => {
    vi.mocked(providerMock.runStructuredVisionTask).mockRejectedValue(new Error("secret internal stack"));
    const response = await POST(buildRequest(jpegForm()));
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain("secret internal stack");
  });
});
