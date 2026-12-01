import { describe, expect, it, vi } from "vitest";
import { AnthropicVisionProvider } from "@/lib/ai/anthropic";
import { ProviderError, type StructuredVisionRequest } from "@/lib/ai/provider";

const TOOL_NAME = "report_packaging_analysis";

function makeRequest(deadlineFromNow = 60_000): StructuredVisionRequest {
  return {
    systemPrompt: "system",
    userText: "inspect",
    image: { mediaType: "image/jpeg", base64: "AAAA" },
    tool: { name: TOOL_NAME, description: "d", inputSchema: { type: "object" } },
    deadline: Date.now() + deadlineFromNow,
  };
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

const toolUseBody = {
  model: "claude-sonnet-5-5",
  stop_reason: "tool_use",
  content: [{ type: "tool_use", id: "t1", name: TOOL_NAME, input: { hello: "world" } }],
  usage: { input_tokens: 1200, output_tokens: 300 },
};

function makeProvider(fetchImpl: typeof fetch) {
  return new AnthropicVisionProvider({
    apiKey: "test-key",
    model: "claude-sonnet-5-5",
    baseUrl: "https://api.example.test/",
    fetchImpl,
    sleep: async () => undefined,
  });
}

describe("AnthropicVisionProvider", () => {
  it("sends a forced tool call with the image before the text", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(toolUseBody));
    const result = await makeProvider(fetchMock).runStructuredVisionTask(makeRequest());

    expect(result.output).toEqual({ hello: "world" });
    expect(result.usage).toEqual({ inputTokens: 1200, outputTokens: 300 });
    expect(result.attempts).toBe(1);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.example.test/v1/messages");
    const headers = init?.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("test-key");
    expect(headers["anthropic-version"]).toBe("2023-06-01");

    const body = JSON.parse(String(init?.body));
    expect(body.tool_choice).toEqual({ type: "tool", name: TOOL_NAME });
    expect(body.messages[0].content[0].type).toBe("image");
    expect(body.messages[0].content[1].type).toBe("text");
  });

  it("sends text-only requests without an image block and honours maxOutputTokens", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(toolUseBody));
    const { image: _image, ...textOnly } = makeRequest();
    await makeProvider(fetchMock).runStructuredVisionTask({ ...textOnly, maxOutputTokens: 1500 });

    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(body.max_tokens).toBe(1500);
    expect(body.messages[0].content).toEqual([{ type: "text", text: "inspect" }]);
  });

  it("retries once on an overloaded response, then succeeds", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: "overloaded" }, 529))
      .mockResolvedValueOnce(jsonResponse(toolUseBody));
    const result = await makeProvider(fetchMock).runStructuredVisionTask(makeRequest());
    expect(result.attempts).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry authentication failures", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse({ error: "bad key" }, 401));
    await expect(makeProvider(fetchMock).runStructuredVisionTask(makeRequest())).rejects.toMatchObject({
      kind: "auth",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps max_tokens and missing tool calls to output errors", async () => {
    const truncated = vi.fn<typeof fetch>(async () => jsonResponse({ ...toolUseBody, stop_reason: "max_tokens" }));
    await expect(makeProvider(truncated).runStructuredVisionTask(makeRequest())).rejects.toMatchObject({
      kind: "truncated",
    });

    const textOnly = vi.fn<typeof fetch>(async () =>
      jsonResponse({ ...toolUseBody, content: [{ type: "text", text: "hi" }] }),
    );
    await expect(makeProvider(textOnly).runStructuredVisionTask(makeRequest())).rejects.toMatchObject({
      kind: "no_structured_output",
    });
  });

  it("maps network failures to a retryable error", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    const error = await makeProvider(fetchMock)
      .runStructuredVisionTask(makeRequest())
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as ProviderError).kind).toBe("network");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not start an attempt when the deadline is too close", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(toolUseBody));
    await expect(makeProvider(fetchMock).runStructuredVisionTask(makeRequest(1_000))).rejects.toMatchObject({
      kind: "timeout",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
