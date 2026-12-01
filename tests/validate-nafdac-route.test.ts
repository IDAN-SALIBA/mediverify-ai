import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RateLimiter } from "@/lib/http/rate-limit";
import { POST } from "@/app/api/validate-nafdac/route";
import { testSnapshot } from "./fixtures/registry-snapshot";

const { limiterMock } = vi.hoisted(() => ({
  limiterMock: { limit: vi.fn<RateLimiter["limit"]>() } satisfies RateLimiter,
}));

vi.mock("@/lib/http/rate-limit", () => ({ getNafdacRateLimiter: () => limiterMock }));
vi.mock("@/lib/nafdac/registry", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/nafdac/registry")>();
  return { ...original, getRegistry: async () => original.createSnapshotRegistry(testSnapshot) };
});

function post(body: unknown, contentType = "application/json"): Promise<Response> {
  return POST(
    new Request("http://localhost/api/validate-nafdac", {
      method: "POST",
      headers: { "content-type": contentType },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.mocked(limiterMock.limit).mockResolvedValue({ success: true, remaining: 29, retryAfterSeconds: 0 });
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("POST /api/validate-nafdac", () => {
  it("returns a full assessment", async () => {
    const response = await post({ regNo: "04-6433", productName: "Projeanil" });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.data.signal).toBe("warning");
    expect(body.data.format.normalized).toBe("04-6433");
  });

  it("accepts a request without a product name", async () => {
    const body = await (await post({ regNo: "A4-1001" })).json();
    expect(body.data.signal).toBe("inconclusive");
  });

  it("rejects non-JSON content types and malformed JSON", async () => {
    expect((await post("regNo=A4-1001", "application/x-www-form-urlencoded")).status).toBe(400);
    expect((await post("{not json")).status).toBe(400);
  });

  it("rejects missing or oversized fields", async () => {
    expect((await post({})).status).toBe(400);
    expect((await post({ regNo: "A".repeat(41) })).status).toBe(400);
    expect((await post({ regNo: "A4-1001", productName: "x".repeat(81) })).status).toBe(400);
  });

  it("returns 429 when rate limited", async () => {
    vi.mocked(limiterMock.limit).mockResolvedValue({ success: false, remaining: 0, retryAfterSeconds: 10 });
    const response = await post({ regNo: "A4-1001" });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("10");
  });
});
