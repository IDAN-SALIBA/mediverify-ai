/**
 * Packaging evaluation: runs every labelled photo through the REAL pipeline (vision model →
 * normalisation → schema validation → Trust Score) and writes a report to evals/reports/.
 *
 *   npm run evals
 *
 * Needs ANTHROPIC_API_KEY (in .env.local) and evals/packaging/labels.json; see the README in
 * this folder. Each photo costs one vision API call.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { analyzePackaging } from "@/lib/ai/analyze-packaging";
import { getVisionProvider } from "@/lib/ai/get-provider";
import { PACKAGING_ANALYZER_PROMPT_VERSION } from "@/lib/ai/prompts/packaging-analyzer";
import type { PackagingAnalysis } from "@/lib/ai/schemas/packaging-analysis";
import { DECLARED_VIEW_OPTIONS, DECLARED_VIEW_VALUES, MAX_UPLOAD_BYTES } from "@/lib/api/contracts";
import {
  computeEvalMetrics,
  renderMetricsMarkdown,
  type CaseOutcome,
  type FieldComparison,
} from "@/lib/evals/metrics";
import { validateImageBytes } from "@/lib/image/validate-upload";
import { createLogger } from "@/lib/observability/logger";
import { assessTrust } from "@/lib/scoring/trust-score";

const ROOT = path.join(process.cwd(), "evals");
const LABELS_FILE = path.join(ROOT, "packaging", "labels.json");
const IMAGES_DIR = path.join(ROOT, "packaging", "images");
const REPORTS_DIR = path.join(ROOT, "reports");
const CONCURRENCY = 2;

const ExpectedSchema = z
  .object({
    nafdacRegNo: z.string().min(1).optional(),
    batch: z.string().min(1).optional(),
    expiry: z.string().min(1).optional(),
  })
  .strict();

const LabelsSchema = z
  .object({
    cases: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9-]+$/),
            label: z.enum(["genuine", "counterfeit"]),
            productName: z.string().min(1).optional(),
            source: z.string().min(1),
            notes: z.string().optional(),
            photos: z
              .array(
                z
                  .object({
                    file: z.string().min(1),
                    view: z.enum(DECLARED_VIEW_VALUES).optional(),
                    expected: ExpectedSchema.optional(),
                  })
                  .strict(),
              )
              .min(1)
              .max(4),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

type Labels = z.infer<typeof LabelsSchema>;
type LabelledCase = Labels["cases"][number];

async function loadLabels(): Promise<Labels | null> {
  try {
    return LabelsSchema.parse(JSON.parse(await readFile(LABELS_FILE, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function run(): Promise<void> {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index] as T);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

interface PhotoRun {
  file: string;
  analysis: PackagingAnalysis | null;
  error: string | null;
  fields: FieldComparison[];
}

async function runCase(labelled: LabelledCase, today: string): Promise<{ outcome: CaseOutcome; photos: PhotoRun[] }> {
  const logger = createLogger({ component: "eval", caseId: labelled.id });
  const photos: PhotoRun[] = [];

  for (const photo of labelled.photos) {
    const bytes = new Uint8Array(await readFile(path.join(IMAGES_DIR, photo.file)));
    const validation = validateImageBytes(bytes, MAX_UPLOAD_BYTES);
    if (!validation.ok) {
      photos.push({ file: photo.file, analysis: null, error: `invalid image: ${validation.reason}`, fields: [] });
      continue;
    }
    try {
      const result = await analyzePackaging(
        {
          image: { mediaType: validation.mediaType, base64: Buffer.from(bytes).toString("base64") },
          context: {
            claimedProductName: labelled.productName,
            declaredView: DECLARED_VIEW_OPTIONS.find((option) => option.value === photo.view)?.label,
          },
        },
        { provider: getVisionProvider(), logger },
      );
      const extracted = result.analysis.regulatory_and_batch;
      const fields: FieldComparison[] = [];
      if (photo.expected?.nafdacRegNo) fields.push({ field: "nafdacRegNo", expected: photo.expected.nafdacRegNo, actual: extracted.nafdac_reg_no.value });
      if (photo.expected?.batch) fields.push({ field: "batch", expected: photo.expected.batch, actual: extracted.batch_or_lot_number.value });
      if (photo.expected?.expiry) fields.push({ field: "expiry", expected: photo.expected.expiry, actual: extracted.expiry_date.value });
      photos.push({ file: photo.file, analysis: result.analysis, error: null, fields });
    } catch (error) {
      photos.push({ file: photo.file, analysis: null, error: (error as Error).message, fields: [] });
    }
  }

  const assessment = assessTrust({
    packaging: photos.map((photo) => photo.analysis).filter((analysis): analysis is PackagingAnalysis => analysis !== null),
    nafdac: null,
    today,
  });

  return {
    outcome: {
      id: labelled.id,
      label: labelled.label,
      verdict: assessment.verdict,
      riskPoints: assessment.riskPoints,
      decisive: assessment.factors.some((factor) => factor.impact === "critical" && factor.points > 0),
    },
    photos,
  };
}

describe("packaging evaluation", () => {
  it("runs the labelled set and writes a report", async () => {
    if (!process.env.ANTHROPIC_API_KEY) {
      console.warn("Skipping evaluation: set ANTHROPIC_API_KEY in .env.local.");
      return;
    }
    const labels = await loadLabels();
    if (!labels) {
      console.warn(`Skipping evaluation: create ${path.relative(process.cwd(), LABELS_FILE)} (see evals/packaging/README.md).`);
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const runs = await mapWithConcurrency(labels.cases, CONCURRENCY, (labelled) => runCase(labelled, today));
    const metrics = computeEvalMetrics(
      runs.map((run) => run.outcome),
      runs.flatMap((run) => run.photos.flatMap((photo) => photo.fields)),
    );

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const meta = { model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5", promptVersion: PACKAGING_ANALYZER_PROMPT_VERSION, date: stamp };
    await mkdir(REPORTS_DIR, { recursive: true });
    await writeFile(path.join(REPORTS_DIR, `packaging-${stamp}.md`), renderMetricsMarkdown(metrics, meta));
    await writeFile(
      path.join(REPORTS_DIR, `packaging-${stamp}.json`),
      JSON.stringify({ meta, metrics, runs }, null, 2),
    );

    console.info(renderMetricsMarkdown(metrics, meta));
    const failedPhotos = runs.flatMap((run) => run.photos.filter((photo) => photo.error).map((photo) => `${photo.file}: ${photo.error}`));
    expect(failedPhotos, "Some photos could not be analysed").toEqual([]);
  });
});
