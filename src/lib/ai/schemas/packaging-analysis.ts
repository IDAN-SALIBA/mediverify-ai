/**
 * MediVerify AI — Packaging Analysis output contract.
 *
 * This file is the single source of truth for what the Vision LLM must return.
 * - The Zod schema validates every model response on the server before it reaches the UI.
 * - The JSON Schema sent to the model (as a forced tool call) is generated from the same Zod
 *   schema, so the prompt contract and the runtime validator can never drift apart.
 *
 * Design rules:
 * - The model reports EVIDENCE only. It never returns a verdict or a trust score; those are
 *   computed deterministically in src/lib/scoring from these findings plus the NAFDAC checks.
 * - Confidence is a 3-level enum, not a float: LLM-generated decimals look precise but are not
 *   calibrated, and enums give the scoring engine stable inputs.
 * - Every object is strict (no extra keys) and every field is required (nullable where a value
 *   may be absent), which is what structured-output modes handle most reliably.
 */
import { z } from "zod";

export const PACKAGING_ANALYSIS_SCHEMA_VERSION = "1.0.0" as const;

/* ------------------------------------------------------------------------------------------ */
/* Enums                                                                                       */
/* ------------------------------------------------------------------------------------------ */

export const ImageQualityIssue = z.enum([
  "blurry",
  "low_light",
  "glare_or_overexposed",
  "partial_view",
  "too_far",
  "obstructed",
  "multiple_products",
  "not_medicine_packaging",
]);

export const PackagingView = z.enum([
  "outer_box_front",
  "outer_box_back",
  "outer_box_side",
  "blister_pack_front",
  "blister_pack_back",
  "bottle_or_container_label",
  "sachet",
  "tamper_seal",
  "package_leaflet",
  "multiple_views",
  "unknown",
]);

export const Legibility = z.enum(["clear", "partial", "illegible", "not_visible"]);

export const CheckCategory = z.enum([
  "typography",
  "spelling_and_grammar",
  "print_and_color_quality",
  "logo_and_branding",
  "batch_and_expiry_marking",
  "regulatory_markings",
  "tamper_evidence",
  "physical_condition",
  "internal_consistency",
]);

/** Ordered list used for prompt text, validation and UI rendering. */
export const CHECK_CATEGORIES = CheckCategory.options;

export const CheckStatus = z.enum(["no_concern", "minor_concern", "major_concern", "not_assessable"]);

export const Severity = z.enum(["low", "medium", "high", "critical"]);

export const Confidence = z.enum(["low", "medium", "high"]);

/**
 * Where the evidence for an anomaly comes from.
 * - directly_observed: provable from this image alone (misspelling, mismatched fonts in one
 *   text block, batch number differs between two printed locations, broken seal).
 * - compared_to_reference_knowledge: relies on the model's memory of what genuine packaging
 *   looks like (colour shade, logo shape). Weighted lower by the scoring engine because
 *   packaging designs change and regional variants exist.
 */
export const EvidenceBasis = z.enum(["directly_observed", "compared_to_reference_knowledge"]);

export const SecurityFeature = z.enum([
  "hologram",
  "scratch_panel",
  "qr_or_datamatrix_code",
  "linear_barcode",
  "tamper_evident_seal",
  "embossed_or_debossed_text",
  "color_shifting_ink",
]);

/* ------------------------------------------------------------------------------------------ */
/* Building blocks                                                                             */
/* ------------------------------------------------------------------------------------------ */

const ExtractedField = z
  .object({
    value: z
      .string()
      .max(200)
      .nullable()
      .describe(
        "Characters exactly as printed, including any spelling errors. Never corrected or completed. Null if not visible or illegible.",
      ),
    legibility: Legibility,
  })
  .strict();

const CategoryCheck = z
  .object({
    category: CheckCategory,
    status: CheckStatus,
    observation: z
      .string()
      .min(1)
      .max(300)
      .describe("One or two factual sentences on what was seen for this category."),
  })
  .strict();

const Anomaly = z
  .object({
    category: CheckCategory,
    severity: Severity,
    confidence: Confidence,
    basis: EvidenceBasis,
    description: z.string().min(1).max(300).describe("What is wrong, stated factually."),
    location: z
      .string()
      .min(1)
      .max(150)
      .describe("Where on the packaging the issue is, e.g. 'expiry line, lower-right of box back'."),
  })
  .strict();

/* ------------------------------------------------------------------------------------------ */
/* Root schema                                                                                 */
/* ------------------------------------------------------------------------------------------ */

const PackagingAnalysisBase = z
  .object({
    image_assessment: z
      .object({
        is_usable: z
          .boolean()
          .describe("False when image quality prevents a reliable inspection of the key text and print."),
        quality_issues: z.array(ImageQualityIssue).max(8),
        retake_guidance: z
          .string()
          .max(300)
          .nullable()
          .describe("Plain-language instruction for a better photo. Required when is_usable is false."),
      })
      .strict(),

    packaging_view: PackagingView,

    product_identification: z
      .object({
        product_name: ExtractedField,
        active_ingredients_and_strength: ExtractedField,
        dosage_form: ExtractedField,
        manufacturer_name: ExtractedField,
        manufacturer_address: ExtractedField,
      })
      .strict(),

    regulatory_and_batch: z
      .object({
        nafdac_reg_no: ExtractedField,
        batch_or_lot_number: ExtractedField,
        manufacturing_date: ExtractedField,
        expiry_date: ExtractedField,
        batch_number_locations_compared: z
          .enum(["match", "mismatch", "only_one_location_visible", "not_visible"])
          .describe("Compares batch numbers when they appear in more than one place in the image."),
      })
      .strict(),

    security_features_observed: z.array(SecurityFeature).max(7),

    checks: z
      .array(CategoryCheck)
      .length(CHECK_CATEGORIES.length)
      .describe("Exactly one entry per check category."),

    anomalies: z.array(Anomaly).max(15),

    limitations: z
      .array(z.string().min(1).max(200))
      .max(6)
      .describe("What this single image cannot show, e.g. 'only the front of the box is visible'."),

    user_summary: z
      .string()
      .min(1)
      .max(600)
      .describe(
        "2-4 plain-English sentences for a non-expert describing what was observed. No verdict words.",
      ),
  })
  .strict();

/**
 * Cross-field rules that JSON Schema cannot express. Enforced on every response; a response
 * that fails them is treated as a model error (retried once, then surfaced as a safe error).
 */
export const PackagingAnalysisSchema = PackagingAnalysisBase.superRefine((data, ctx) => {
  const seen = new Set(data.checks.map((c) => c.category));
  for (const category of CHECK_CATEGORIES) {
    if (!seen.has(category)) {
      ctx.addIssue({
        code: "custom",
        path: ["checks"],
        message: `Missing check for category "${category}".`,
      });
    }
  }
  if (seen.size !== data.checks.length) {
    ctx.addIssue({ code: "custom", path: ["checks"], message: "Duplicate check categories." });
  }

  const { is_usable, retake_guidance, quality_issues } = data.image_assessment;
  if (!is_usable) {
    if (!retake_guidance) {
      ctx.addIssue({
        code: "custom",
        path: ["image_assessment", "retake_guidance"],
        message: "retake_guidance is required when the image is not usable.",
      });
    }
    if (quality_issues.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["image_assessment", "quality_issues"],
        message: "At least one quality issue must be named when the image is not usable.",
      });
    }
    if (data.anomalies.length > 0) {
      ctx.addIssue({
        code: "custom",
        path: ["anomalies"],
        message: "No anomalies may be reported from an unusable image.",
      });
    }
  }

  data.anomalies.forEach((anomaly, index) => {
    if (anomaly.basis === "compared_to_reference_knowledge" && anomaly.confidence === "high") {
      ctx.addIssue({
        code: "custom",
        path: ["anomalies", index, "confidence"],
        message: "Reference-knowledge comparisons cannot carry high confidence.",
      });
    }
  });
});

export type PackagingAnalysis = z.infer<typeof PackagingAnalysisSchema>;
export type ImageQualityIssueValue = z.infer<typeof ImageQualityIssue>;
export type PackagingViewValue = z.infer<typeof PackagingView>;
export type LegibilityValue = z.infer<typeof Legibility>;
export type CheckCategoryValue = z.infer<typeof CheckCategory>;
export type CheckStatusValue = z.infer<typeof CheckStatus>;
export type SeverityValue = z.infer<typeof Severity>;
export type ConfidenceValue = z.infer<typeof Confidence>;
export type EvidenceBasisValue = z.infer<typeof EvidenceBasis>;
export type SecurityFeatureValue = z.infer<typeof SecurityFeature>;
export type PackagingAnomaly = z.infer<typeof Anomaly>;
export type PackagingCheck = z.infer<typeof CategoryCheck>;

/* ------------------------------------------------------------------------------------------ */
/* Model-facing tool definition                                                                */
/* ------------------------------------------------------------------------------------------ */

export const PACKAGING_ANALYSIS_TOOL_NAME = "report_packaging_analysis" as const;

/**
 * Tool definition passed to the Vision API with tool_choice forced to this tool, so the model
 * must answer with arguments matching the schema instead of free text.
 * The base (pre-superRefine) object is converted because refinements have no JSON Schema form.
 */
function buildToolInputSchema(): Record<string, unknown> {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(PackagingAnalysisBase, {
    target: "draft-7",
  }) as Record<string, unknown>;
  return schema;
}

export const PACKAGING_ANALYSIS_TOOL = {
  name: PACKAGING_ANALYSIS_TOOL_NAME,
  description:
    "Report the structured packaging inspection for the supplied medicine photo. Call exactly once.",
  input_schema: buildToolInputSchema(),
} as const;

/* ------------------------------------------------------------------------------------------ */
/* Parsing helper                                                                              */
/* ------------------------------------------------------------------------------------------ */

export type ParseResult =
  | { ok: true; data: PackagingAnalysis }
  | { ok: false; issues: string[] };

export function parsePackagingAnalysis(raw: unknown): ParseResult {
  const result = PackagingAnalysisSchema.safeParse(raw);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  return {
    ok: false,
    issues: result.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
  };
}
