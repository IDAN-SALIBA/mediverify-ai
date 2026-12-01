import { CHECK_CATEGORIES, type PackagingAnalysis } from "@/lib/ai/schemas/packaging-analysis";

const field = (value: string | null, legibility: "clear" | "partial" | "illegible" | "not_visible" = "clear") => ({
  value,
  legibility,
});

/** A complete, valid analysis of a usable photo with one directly observed anomaly. */
export function buildValidAnalysis(): PackagingAnalysis {
  return {
    image_assessment: { is_usable: true, quality_issues: [], retake_guidance: null },
    packaging_view: "outer_box_side",
    product_identification: {
      product_name: field("Coartem"),
      active_ingredients_and_strength: field("Artemether 80 mg / Lumefantrine 480 mg"),
      dosage_form: field("Tablets"),
      manufacturer_name: field("Novartis Pharma AG"),
      manufacturer_address: field(null, "not_visible"),
    },
    regulatory_and_batch: {
      nafdac_reg_no: field("A4-1234"),
      batch_or_lot_number: field("KT0123"),
      manufacturing_date: field("03/2025"),
      expiry_date: field("02/2027"),
      batch_number_locations_compared: "only_one_location_visible",
    },
    security_features_observed: ["linear_barcode"],
    checks: CHECK_CATEGORIES.map((category) => ({
      category,
      status: category === "spelling_and_grammar" ? ("major_concern" as const) : ("no_concern" as const),
      observation: `Observation for ${category}.`,
    })),
    anomalies: [
      {
        category: "spelling_and_grammar",
        severity: "critical",
        confidence: "high",
        basis: "directly_observed",
        description: "Manufacturer name printed as 'Novartls'.",
        location: "manufacturer line, bottom of side panel",
      },
    ],
    limitations: ["Only one side of the box is visible."],
    user_summary: "The manufacturer's name appears to be misspelled on this side of the box.",
  };
}

/** A valid analysis of an unusable photo. */
export function buildUnusableAnalysis(): PackagingAnalysis {
  const base = buildValidAnalysis();
  return {
    ...base,
    image_assessment: {
      is_usable: false,
      quality_issues: ["blurry"],
      retake_guidance: "Hold the phone steady and tap to focus.",
    },
    checks: CHECK_CATEGORIES.map((category) => ({
      category,
      status: "not_assessable" as const,
      observation: "Not assessable because the photo is blurry.",
    })),
    anomalies: [],
    user_summary: "The photo is too blurry to read the printed details.",
  };
}
