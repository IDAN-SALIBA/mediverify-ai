import { describe, expect, it, vi } from "vitest";
import { generateDrugGeneralInfo } from "@/lib/ai/drug-general-info";
import type { StructuredVisionProvider, StructuredVisionRequest } from "@/lib/ai/provider";
import { DRUG_GENERAL_INFO_TOOL } from "@/lib/ai/schemas/drug-general-info";

const validOutput = {
  recognized: true,
  matched_name: "Ibuprofen",
  generic_names: ["Ibuprofen"],
  drug_class: "Non-steroidal anti-inflammatory drug (NSAID)",
  used_for: "Pain, fever and inflammation.",
  common_forms_and_strengths: ["200 mg tablets", "400 mg tablets"],
  brand_owner: null,
  packaging_checks: ["The strength should be printed on the box and blister."],
  important_warnings: ["Avoid if you have had a stomach ulcer.", "Take 400 mg three times a day."],
  seek_help_if: ["Black stools or vomiting blood."],
  suggestions: [],
  confidence: "high",
};

function provider(outputs: unknown[]): StructuredVisionProvider & { requests: StructuredVisionRequest[] } {
  const requests: StructuredVisionRequest[] = [];
  let call = 0;
  return {
    name: "fake",
    requests,
    runStructuredVisionTask: vi.fn(async (request: StructuredVisionRequest) => {
      requests.push(request);
      const output = outputs[Math.min(call, outputs.length - 1)];
      call += 1;
      return { output, model: "test", usage: { inputTokens: 1, outputTokens: 1 }, attempts: 1 };
    }),
  };
}

describe("generateDrugGeneralInfo", () => {
  it("sends a text-only request and strips dosing from the answer", async () => {
    const fake = provider([validOutput]);
    const info = await generateDrugGeneralInfo("ibuprofen", { provider: fake });
    expect(fake.requests[0]?.image).toBeUndefined();
    expect(fake.requests[0]?.userText).toContain("<user_query>ibuprofen</user_query>");
    expect(info.important_warnings).toEqual(["Avoid if you have had a stomach ulcer."]);
  });

  it("retries once when the output is invalid", async () => {
    const fake = provider([{ nonsense: true }, validOutput]);
    const info = await generateDrugGeneralInfo("ibuprofen", { provider: fake });
    expect(info.matched_name).toBe("Ibuprofen");
    expect(fake.requests).toHaveLength(2);
  });

  it("fails safely after repeated invalid output", async () => {
    await expect(generateDrugGeneralInfo("x", { provider: provider([{ nonsense: true }]) })).rejects.toMatchObject({
      code: "AI_INVALID_OUTPUT",
    });
  });

  it("has no dosing fields in its tool schema", () => {
    const properties = Object.keys(DRUG_GENERAL_INFO_TOOL.input_schema.properties as Record<string, unknown>);
    expect(properties.some((key) => /dose|dosing|dosage|frequency|duration|maximum/i.test(key))).toBe(false);
  });
});
