import { describe, expect, it } from "vitest";
import { normalizeNrn, validateNrnFormat } from "@/lib/nafdac/format-rules";

const codes = (input: string) => validateNrnFormat(input).findings.map((finding) => finding.code);

describe("validateNrnFormat: well-formed numbers", () => {
  it.each([
    ["A4-5180", "A4-5180", "medicine"],
    ["B4-8122", "B4-8122", "medicine"],
    ["C4-1234", "C4-1234", "medicine"],
    ["04-6433", "04-6433", "medicine"],
    ["A11-100249", "A11-100249", "medicine"],
    ["A3-1234", "A3-1234", "medical_device"],
    ["A6-0123", "A6-0123", "vaccine_biologic"],
    ["A10-0042", "A10-0042", "veterinary"],
  ] as const)("reads %s as %s (%s)", (input, normalized, family) => {
    const result = validateNrnFormat(input);
    expect(result.verdict).toBe("valid");
    expect(result.normalized).toBe(normalized);
    expect(result.family).toBe(family);
    expect(result.looksLike).toBe("nrn");
  });
});

describe("validateNrnFormat: normalisation", () => {
  it.each([
    ["a4-5180", "A4-5180"],
    ["A4 5180", "A4-5180"],
    ["A4–5180", "A4-5180"],
    ["A4_5180", "A4-5180"],
    ["  a4 - 5180  ", "A4-5180"],
    ["NAFDAC Reg. No.: A4-5180", "A4-5180"],
    ["NAFDAC REG NO A4-5180", "A4-5180"],
    ["NRN A11-100025", "A11-100025"],
    ["A45180", "A4-5180"],
    ["A11100249", "A11-100249"],
    ["046433", "04-6433"],
    ["O4-6433", "04-6433"],
    ["A4-518O", "A4-5180"],
    ["AII-100249", "A11-100249"],
  ])("normalises %j to %s", (input, expected) => {
    expect(normalizeNrn(input)).toBe(expected);
  });

  it("explains corrections it made", () => {
    expect(codes("NAFDAC Reg. No. A4-5180")).toContain("label_text_removed");
    expect(codes("A45180")).toContain("separator_added");
    expect(codes("O4-6433")).toContain("characters_corrected");
  });
});

describe("validateNrnFormat: listings and series", () => {
  it("recognises the L suffix as a listing, not a registration", () => {
    const result = validateNrnFormat("A7-100870L");
    expect(result.normalized).toBe("A7-100870L");
    expect(result.isListing).toBe(true);
    expect(result.family).toBe("herbal_or_listed");
    expect(codes("A7-100870L")).toContain("listing_suffix");
  });

  it("warns when a food/cosmetic series is used", () => {
    const result = validateNrnFormat("01-1234");
    expect(result.family).toBe("non_drug");
    expect(result.findings.find((finding) => finding.code === "non_medicine_series")?.severity).toBe("warning");
  });

  it("flags veterinary series with a caution", () => {
    expect(validateNrnFormat("A9-0012").findings.some((finding) => finding.code === "veterinary_series")).toBe(true);
  });

  it("marks unknown series as unusual, not invalid", () => {
    const result = validateNrnFormat("D4-1234");
    expect(result.verdict).toBe("unusual");
    expect(result.normalized).toBe("D4-1234");
    expect(codes("D4-1234")).toContain("unknown_series");
  });

  it("marks 5-digit numbers and 6-digit numbers not starting with 10 as unusual", () => {
    expect(validateNrnFormat("A4-12345").verdict).toBe("unusual");
    expect(validateNrnFormat("A4-123456").verdict).toBe("unusual");
    expect(validateNrnFormat("A4-100160").verdict).toBe("valid");
  });
});

describe("validateNrnFormat: things that are not NAFDAC numbers", () => {
  it.each(["6151100012345", "615110001234", " 6 151100 012345 "])("detects barcode %j", (input) => {
    const result = validateNrnFormat(input);
    expect(result.looksLike).toBe("barcode");
    expect(result.normalized).toBeNull();
  });

  it.each(["03/04/2027", "3/4/27", "02/2027"])("detects date %j", (input) => {
    expect(validateNrnFormat(input).looksLike).toBe("date");
  });

  it.each(["hello", "A4-12", "A4-1234567", "XYZ-1234", "1234"])("rejects %j", (input) => {
    const result = validateNrnFormat(input);
    expect(result.verdict).toBe("invalid");
    expect(result.normalized).toBeNull();
  });

  it("handles empty input", () => {
    expect(validateNrnFormat("   ").looksLike).toBe("empty");
  });

  it("caps very long input", () => {
    expect(validateNrnFormat("A".repeat(10_000)).input.length).toBeLessThanOrEqual(60);
  });
});
