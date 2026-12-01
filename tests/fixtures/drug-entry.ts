import type { DrugContent, DrugEntry } from "@/lib/drugs/schema";

export function buildDrugContent(overrides: Partial<DrugContent> = {}): DrugContent {
  return {
    displayName: "Testamol",
    aliases: ["Testamol Forte"],
    genericName: "Testacetamol",
    drugClass: "Test analgesic",
    usedFor: "Testing.",
    activeIngredients: [{ name: "Testacetamol", strength: "500 mg per tablet" }],
    formsAndStrengths: ["500 mg tablets"],
    brandOwner: "Test Pharma",
    manufacturerNote: null,
    adultDosing: {
      appliesTo: "Adults",
      doseInstructions: ["1 tablet when needed."],
      maximum: "No more than 4 tablets in 24 hours.",
      howToTake: [],
      duration: null,
    },
    childrenNote: "Ask a pharmacist.",
    keyWarnings: ["Test warning."],
    seekHelpIf: ["Test emergency."],
    packagingRedFlags: ["Test red flag."],
    sources: [{ title: "Test source", url: "https://example.org/label" }],
    ...overrides,
  };
}

export function buildDrugEntry(review: DrugEntry["review"] = { status: "draft" }, id = "testamol"): DrugEntry {
  return { schemaVersion: 1, id, content: buildDrugContent(), review };
}
