import { describe, expect, it } from "vitest";
import { containsDosingInstruction, stripDosing } from "@/lib/ai/dosing-guard";
import type { DrugGeneralInfo } from "@/lib/ai/schemas/drug-general-info";

describe("containsDosingInstruction", () => {
  it.each([
    "Take 2 tablets every 6 hours.",
    "500 mg three times a day",
    "Give one capsule daily",
    "10 ml twice daily for children",
    "Adults: 1 g every 4-6 hours",
    "Use 20 mg/kg per dose",
    "Do not exceed 4 g in 24 hours",
    "Take it 3 times a day with food",
    "Continue for 5 days",
    "Swallow half a tablet at night",
  ])("flags %j", (text) => {
    expect(containsDosingInstruction(text)).toBe(true);
  });

  it.each([
    "500 mg tablets",
    "Oral suspension 250 mg/5 ml",
    "Do not use if you are allergic to penicillin.",
    "Check the batch number on both the box and the blister.",
    "Severe malaria needs hospital care straight away.",
    "Tell your doctor if you take warfarin.",
  ])("allows %j", (text) => {
    expect(containsDosingInstruction(text)).toBe(false);
  });
});

describe("stripDosing", () => {
  const base: DrugGeneralInfo = {
    recognized: true,
    matched_name: "Testmed",
    generic_names: ["testamine"],
    drug_class: "Test class",
    used_for: "Take 2 tablets every 6 hours for pain.",
    common_forms_and_strengths: ["500 mg tablets", "Take 500 mg twice daily"],
    brand_owner: null,
    packaging_checks: ["Check the strength is printed.", "Usual dose is 1 tablet three times a day."],
    important_warnings: ["Do not use if allergic.", "Maximum 8 tablets in 24 hours."],
    seek_help_if: ["Difficulty breathing."],
    suggestions: [],
    confidence: "high",
  };

  it("removes dosing from every field while keeping product strengths", () => {
    const { info, removedCount } = stripDosing(base);
    expect(info.used_for).toBeNull();
    expect(info.common_forms_and_strengths).toEqual(["500 mg tablets"]);
    expect(info.packaging_checks).toEqual(["Check the strength is printed."]);
    expect(info.important_warnings).toEqual(["Do not use if allergic."]);
    expect(removedCount).toBe(4);
  });

  it("leaves clean output untouched", () => {
    const clean = { ...base, used_for: "Pain relief.", common_forms_and_strengths: ["500 mg tablets"], packaging_checks: [], important_warnings: [] };
    expect(stripDosing(clean)).toEqual({ info: clean, removedCount: 0 });
  });
});
