/**
 * Drug catalog entry format: content plus a pharmacist review record.
 *
 * One JSON file per drug in data/drugs/<id>.json. Every object is strict (unknown keys are
 * rejected) and every field is required, so the parsed entry is exactly what is in the file.
 * That matters because approvals are tied to a fingerprint of the content (content-hash.ts):
 * whatever the pharmacist reviewed is byte-for-byte what users see.
 */
import { z } from "zod";

export const DRUG_ENTRY_SCHEMA_VERSION = 1 as const;

const text = z.string().trim().min(1);
const textList = z.array(text);

export const SourceSchema = z
  .object({
    title: text,
    url: z.url().refine((value) => value.startsWith("https://"), "Sources must use https URLs."),
  })
  .strict();

export const AdultDosingSchema = z
  .object({
    /** Who and which product strength the instructions apply to. */
    appliesTo: text,
    doseInstructions: textList.min(1),
    maximum: text.nullable(),
    howToTake: textList,
    duration: text.nullable(),
  })
  .strict();

export const DrugContentSchema = z
  .object({
    displayName: text,
    aliases: textList,
    genericName: text,
    drugClass: text,
    usedFor: text,
    activeIngredients: z.array(z.object({ name: text, strength: text }).strict()).min(1),
    formsAndStrengths: textList.min(1),
    /** Company that owns the brand, or null for generics made by many companies. */
    brandOwner: text.nullable(),
    manufacturerNote: text.nullable(),
    /** Null when the entry deliberately carries no dosing (e.g. prescription-only use). */
    adultDosing: AdultDosingSchema.nullable(),
    childrenNote: text,
    keyWarnings: textList.min(1),
    seekHelpIf: textList.min(1),
    packagingRedFlags: textList.min(1),
    sources: z.array(SourceSchema).min(1),
  })
  .strict();

export const ReviewerSchema = z
  .object({
    name: text,
    /** Pharmacists Council of Nigeria registration number, if the reviewer agrees to publish it. */
    pcnRegistrationNumber: text.nullable(),
  })
  .strict();

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");

export const ReviewSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("draft") }).strict(),
  z
    .object({
      status: z.literal("approved"),
      reviewer: ReviewerSchema,
      reviewedAt: isoDate,
      /** SHA-256 of the canonical content at approval time. */
      contentHash: z.string().regex(/^[a-f0-9]{64}$/, "contentHash must be a SHA-256 hex digest."),
      notes: text.nullable(),
    })
    .strict(),
  z
    .object({
      status: z.literal("changes_requested"),
      reviewer: ReviewerSchema,
      reviewedAt: isoDate,
      notes: text,
    })
    .strict(),
]);

export const DrugEntrySchema = z
  .object({
    schemaVersion: z.literal(DRUG_ENTRY_SCHEMA_VERSION),
    id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "id must be lowercase-kebab-case."),
    content: DrugContentSchema,
    review: ReviewSchema,
  })
  .strict();

export type DrugContent = z.infer<typeof DrugContentSchema>;
export type DrugReview = z.infer<typeof ReviewSchema>;
export type DrugEntry = z.infer<typeof DrugEntrySchema>;
export type AdultDosing = z.infer<typeof AdultDosingSchema>;
