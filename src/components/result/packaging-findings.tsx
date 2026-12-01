import Link from "next/link";
import type {
  CheckStatusValue,
  PackagingAnalysis,
  PackagingAnomaly,
  SeverityValue,
} from "@/lib/ai/schemas/packaging-analysis";
import {
  BATCH_COMPARISON_LABELS,
  CHECK_CATEGORY_LABELS,
  CHECK_STATUS_LABELS,
  EVIDENCE_BASIS_LABELS,
  EXTRACTED_FIELD_LABELS,
  IMAGE_QUALITY_ISSUE_LABELS,
  LEGIBILITY_LABELS,
  PACKAGING_VIEW_LABELS,
  SECURITY_FEATURE_LABELS,
  SEVERITY_LABELS,
  SEVERITY_ORDER,
} from "@/content/packaging-labels";
import { NO_ANOMALIES_NOTICE, PACKAGING_RESULT_NOTICE } from "@/content/disclaimers";
import { PHOTO_TIPS } from "@/content/photo-guidance";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { card } from "@/components/ui/styles";

const STATUS_TONES: Record<CheckStatusValue, StatusTone> = {
  no_concern: "ok",
  minor_concern: "warn",
  major_concern: "danger",
  not_assessable: "neutral",
};

const SEVERITY_TONES: Record<SeverityValue, StatusTone> = {
  critical: "danger",
  high: "danger",
  medium: "warn",
  low: "neutral",
};

type ExtractedFieldKey = keyof typeof EXTRACTED_FIELD_LABELS;

interface ExtractedRow {
  key: ExtractedFieldKey;
  value: string | null;
  legibility: PackagingAnalysis["regulatory_and_batch"]["expiry_date"]["legibility"];
}

function extractedRows(analysis: PackagingAnalysis): ExtractedRow[] {
  const product = analysis.product_identification;
  const regulatory = analysis.regulatory_and_batch;
  const fields = {
    product_name: product.product_name,
    active_ingredients_and_strength: product.active_ingredients_and_strength,
    dosage_form: product.dosage_form,
    manufacturer_name: product.manufacturer_name,
    manufacturer_address: product.manufacturer_address,
    nafdac_reg_no: regulatory.nafdac_reg_no,
    batch_or_lot_number: regulatory.batch_or_lot_number,
    manufacturing_date: regulatory.manufacturing_date,
    expiry_date: regulatory.expiry_date,
  } satisfies Record<ExtractedFieldKey, { value: string | null; legibility: ExtractedRow["legibility"] }>;

  return (Object.keys(fields) as ExtractedFieldKey[]).map((key) => ({
    key,
    value: fields[key].value,
    legibility: fields[key].legibility,
  }));
}

function sortAnomalies(anomalies: PackagingAnomaly[]): PackagingAnomaly[] {
  return [...anomalies].sort((a, b) => {
    const bySeverity = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (bySeverity !== 0) return bySeverity;
    // Directly observed evidence first within the same severity.
    if (a.basis !== b.basis) return a.basis === "directly_observed" ? -1 : 1;
    return 0;
  });
}

function RetakePanel({ analysis, onRetake }: { analysis: PackagingAnalysis; onRetake: () => void }) {
  const { quality_issues, retake_guidance } = analysis.image_assessment;
  return (
    <section aria-labelledby="retake-heading" className={`${card} space-y-3 border-warn bg-warn-soft`}>
      <h2 id="retake-heading" className="text-xl font-bold text-ink">
        Please retake the photo
      </h2>
      <p className="text-ink">
        We couldn&apos;t see the packaging clearly enough to check it properly. We would rather ask for a better photo
        than guess.
      </p>
      {retake_guidance && <p className="font-semibold text-ink">{retake_guidance}</p>}
      {quality_issues.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-ink">
          {quality_issues.map((issue) => (
            <li key={issue}>{IMAGE_QUALITY_ISSUE_LABELS[issue]}</li>
          ))}
        </ul>
      )}
      <details className="text-ink-muted">
        <summary className="cursor-pointer font-semibold text-ink">Tips for a good photo</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {PHOTO_TIPS.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </details>
      <button
        type="button"
        onClick={onRetake}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-brand px-5 py-3 text-base font-semibold text-white hover:bg-brand-strong"
      >
        Take another photo
      </button>
    </section>
  );
}

export function PackagingFindings({
  analysis,
  onRetake,
  showNafdacLink = true,
}: {
  analysis: PackagingAnalysis;
  onRetake: () => void;
  /** Hidden inside the guided check, which has its own NAFDAC step. */
  showNafdacLink?: boolean;
}) {
  if (!analysis.image_assessment.is_usable) {
    return <RetakePanel analysis={analysis} onRetake={onRetake} />;
  }

  const anomalies = sortAnomalies(analysis.anomalies);
  const rows = extractedRows(analysis);
  const batchComparison = analysis.regulatory_and_batch.batch_number_locations_compared;

  return (
    <div className="space-y-5">
      <section aria-labelledby="summary-heading" className={`${card} space-y-2`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="summary-heading" className="text-xl font-bold">
            What we saw
          </h2>
          <span className="text-sm text-ink-muted">{PACKAGING_VIEW_LABELS[analysis.packaging_view]}</span>
        </div>
        <p className="text-ink">{analysis.user_summary}</p>
        <p className="rounded-lg bg-brand-soft p-3 text-sm text-ink">{PACKAGING_RESULT_NOTICE}</p>
      </section>

      <section aria-labelledby="warnings-heading" className="space-y-3">
        <h2 id="warnings-heading" className="text-xl font-bold">
          Warning signs {anomalies.length > 0 && <span className="text-ink-muted">({anomalies.length})</span>}
        </h2>
        {anomalies.length === 0 ? (
          <p className={`${card} text-ink`}>{NO_ANOMALIES_NOTICE}</p>
        ) : (
          <ul className="space-y-3">
            {anomalies.map((anomaly, index) => (
              <li
                key={`${anomaly.category}-${index}`}
                className={`${card} space-y-2 ${SEVERITY_TONES[anomaly.severity] === "danger" ? "border-danger" : ""}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={SEVERITY_TONES[anomaly.severity]} label={SEVERITY_LABELS[anomaly.severity]} />
                  <span className="text-sm font-semibold text-ink-muted">
                    {CHECK_CATEGORY_LABELS[anomaly.category]}
                  </span>
                </div>
                <p className="text-ink">{anomaly.description}</p>
                <p className="text-sm text-ink-muted">
                  <span className="font-semibold">Where: </span>
                  {anomaly.location}
                </p>
                <p className="text-sm text-ink-muted">
                  {EVIDENCE_BASIS_LABELS[anomaly.basis]} · {anomaly.confidence} confidence
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="checks-heading" className="space-y-3">
        <h2 id="checks-heading" className="text-xl font-bold">
          Checks performed
        </h2>
        <ul className={`${card} divide-y divide-line p-0 sm:p-0`}>
          {analysis.checks.map((check) => (
            <li key={check.category} className="space-y-1 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{CHECK_CATEGORY_LABELS[check.category]}</span>
                <StatusBadge tone={STATUS_TONES[check.status]} label={CHECK_STATUS_LABELS[check.status]} />
              </div>
              <p className="text-sm text-ink-muted">{check.observation}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="details-heading" className="space-y-3">
        <h2 id="details-heading" className="text-xl font-bold">
          Details read from the pack
        </h2>
        <div className={card}>
          <dl className="divide-y divide-line">
            {rows.map((row) => (
              <div key={row.key} className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-[12rem_1fr]">
                <dt className="font-semibold">{EXTRACTED_FIELD_LABELS[row.key]}</dt>
                <dd className="break-words">
                  {row.value ? (
                    <>
                      <span className="font-mono">{row.value}</span>
                      {row.legibility !== "clear" && (
                        <span className="ml-2 text-sm text-ink-muted">({LEGIBILITY_LABELS[row.legibility]})</span>
                      )}
                    </>
                  ) : (
                    <span className="text-ink-muted">{LEGIBILITY_LABELS[row.legibility]}</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-ink-muted">{BATCH_COMPARISON_LABELS[batchComparison]}</p>
          {showNafdacLink && analysis.regulatory_and_batch.nafdac_reg_no.value && (
            <Link
              href={{
                pathname: "/nafdac",
                query: {
                  regNo: analysis.regulatory_and_batch.nafdac_reg_no.value,
                  ...(analysis.product_identification.product_name.value
                    ? { product: analysis.product_identification.product_name.value }
                    : {}),
                },
              }}
              className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-lg border-2 border-brand px-5 py-3 font-semibold text-brand hover:bg-brand-soft"
            >
              Check this NAFDAC number
            </Link>
          )}
          {analysis.security_features_observed.length > 0 && (
            <p className="mt-1 text-sm text-ink-muted">
              <span className="font-semibold">Security features seen: </span>
              {analysis.security_features_observed.map((feature) => SECURITY_FEATURE_LABELS[feature]).join(", ")}
            </p>
          )}
        </div>
      </section>

      {analysis.limitations.length > 0 && (
        <section aria-labelledby="limits-heading" className="space-y-2">
          <h2 id="limits-heading" className="text-lg font-bold">
            What this photo can&apos;t show
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-ink-muted">
            {analysis.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
