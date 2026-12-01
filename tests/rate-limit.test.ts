import { describe, expect, it } from "vitest";
import { combineRateLimiters, createMemoryRateLimiter } from "@/lib/http/rate-limit";

describe("createMemoryRateLimiter", () => {
  it("allows up to the limit, then rejects until the window resets", async () => {
    let now = 0;
    const limiter = createMemoryRateLimiter({ max: 2, windowSeconds: 60 }, () => now);

    expect((await limiter.limit("ip")).success).toBe(true);
    expect((await limiter.limit("ip")).success).toBe(true);
    const blocked = await limiter.limit("ip");
    expect(blocked.success).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(60);

    now = 60_000;
    expect((await limiter.limit("ip")).success).toBe(true);
  });

  it("tracks identifiers separately", async () => {
    const limiter = createMemoryRateLimiter({ max: 1, windowSeconds: 60 }, () => 0);
    expect((await limiter.limit("a")).success).toBe(true);
    expect((await limiter.limit("b")).success).toBe(true);
    expect((await limiter.limit("a")).success).toBe(false);
  });
});

describe("combineRateLimiters", () => {
  it("rejects when any window is exhausted and does not consume later windows", async () => {
    const burst = createMemoryRateLimiter({ max: 1, windowSeconds: 60 }, () => 0);
    const daily = createMemoryRateLimiter({ max: 5, windowSeconds: 86_400 }, () => 0);
    const combined = combineRateLimiters([burst, daily]);

    expect((await combined.limit("ip")).success).toBe(true);
    expect((await combined.limit("ip")).success).toBe(false);

    const dailyState = await daily.limit("ip");
    expect(dailyState.remaining).toBe(3);
  });
});
