/**
 * Output contract for AI-generated general drug information (used only for medicines that are
 * not in the pharmacist-reviewed catalog).
 *
 * Safety by construction: there is deliberately NO field for doses, frequencies, durations or
 * maximum amounts, so the UI cannot render AI-generated dosing even if the model writes it.
 * Free-text fields are also scanned for dosing instructions (dosing-guard.ts) and any item
 * that looks like one is removed.
 */
import { z } from "zod";

export const DRUG_GENERAL_INFO_SCHEMA_VERSION = "1.0.0" as const;

const shortText = z.string().trim().min(1).max(300);
const textList = (max: number) => z.array(shortText).max(max);

const DrugGeneralInfoBase = z
  .object({
    recognized: z
      .boolean()
      .describe("True only if the query clearly names a real medicine or active ingredient you know well."),
    matched_name: shortText.nullable().describe("The medicine you understood, e.g. 'Augmentin (amoxicillin + clavulanic acid)'."),
    generic_names: textList(6),
    drug_class: shortText.nullable(),
    used_for: shortText.nullable().describe("Plain-language main uses. No doses."),
    common_forms_and_strengths: textList(8).describe("Forms and product strengths, e.g. '500 mg tablets'. Not doses to take."),
    brand_owner: shortText.nullable().describe("Company owning the brand, only if certain. Null for generics or if unsure."),
    packaging_checks: textList(6).describe("Product-specific things to check on the pack. No doses."),
    important_warnings: textList(6).describe("Major safety warnings. No doses or amounts."),
    seek_help_if: textList(5),
    suggestions: textList(5).describe("If not recognized or ambiguous: medicine names the user may have meant."),
    confidence: z.enum(["low", "medium", "high"]),
  })
  .strict();

export const DrugGeneralInfoSchema = DrugGeneralInfoBase.superRefine((data, ctx) => {
  if (data.recognized && !data.matched_name) {
    ctx.addIssue({ code: "custom", path: ["matched_name"], message: "matched_name is required when recognized." });
  }
});

export type DrugGeneralInfo = z.infer<typeof DrugGeneralInfoSchema>;

export const DRUG_GENERAL_INFO_TOOL_NAME = "report_drug_general_info" as const;

function buildToolInputSchema(): Record<string, unknown> {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(DrugGeneralInfoBase, { target: "draft-7" }) as Record<
    string,
    unknown
  >;
  return schema;
}

export const DRUG_GENERAL_INFO_TOOL = {
  name: DRUG_GENERAL_INFO_TOOL_NAME,
  description: "Report general, non-dosing information about the medicine the user asked about. Call exactly once.",
  input_schema: buildToolInputSchema(),
} as const;
