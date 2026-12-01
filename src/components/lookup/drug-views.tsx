import Link from "next/link";
import type { ReactNode } from "react";
import { StatusBadge } from "@/components/ui/status-badge";
import { card } from "@/components/ui/styles";
import { DRUG_COPY } from "@/content/drug-copy";
import type { DrugGeneralInfo } from "@/lib/ai/schemas/drug-general-info";
import type { CatalogDrug, RelatedDrug } from "@/lib/drugs/types";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`${card} space-y-2`}>
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function BulletList({ items }: { items: readonly string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function formatDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function NextChecks({ productName }: { productName: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Link
        href="/check"
        className="inline-flex min-h-12 items-center justify-center rounded-lg bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-strong"
      >
        Check the packaging
      </Link>
      <Link
        href={{ pathname: "/nafdac", query: { product: productName } }}
        className="inline-flex min-h-12 items-center justify-center rounded-lg border-2 border-brand px-5 py-3 font-semibold text-brand hover:bg-brand-soft"
      >
        Check its NAFDAC number
      </Link>
    </div>
  );
}

export function RelatedDrugs({ related, onSelect }: { related: RelatedDrug[]; onSelect: (name: string) => void }) {
  if (related.length === 0) return null;
  return (
    <section aria-labelledby="related-heading" className="space-y-2">
      <h2 id="related-heading" className="text-lg font-bold">
        Related medicines with reviewed information
      </h2>
      <ul className="flex flex-wrap gap-2">
        {related.map((drug) => (
          <li key={drug.id}>
            <button
              type="button"
              onClick={() => onSelect(drug.displayName)}
              className="min-h-11 rounded-full border border-brand bg-surface px-4 py-2 text-sm font-semibold text-brand hover:bg-brand-soft"
            >
              {drug.displayName} <span className="font-normal text-ink-muted">({drug.genericName})</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CatalogDrugView({ drug }: { drug: CatalogDrug }) {
  const c = drug.content;
  const approved = drug.review.state === "approved";
  const banner =
    drug.review.state === "draft"
      ? DRUG_COPY.draftBanner
      : drug.review.state === "stale"
        ? DRUG_COPY.staleBanner
        : drug.review.state === "changes_requested"
          ? DRUG_COPY.changesRequestedBanner
          : null;

  return (
    <div className="space-y-4">
      {banner && (
        <p role="alert" className="rounded-xl border-2 border-danger bg-danger-soft p-4 font-semibold text-ink">
          {banner}
        </p>
      )}

      <section className={`${card} space-y-2`}>
        {approved && drug.review.reviewerName && (
          <StatusBadge
            tone="ok"
            label={`${DRUG_COPY.reviewedBadge}: ${drug.review.reviewerName}, ${formatDate(drug.review.reviewedAt)}`}
          />
        )}
        <h2 className="text-2xl font-bold">{c.displayName}</h2>
        <p className="text-ink-muted">
          {c.genericName} · {c.drugClass}
        </p>
        <p>{c.usedFor}</p>
      </section>

      <Section id="drug-ingredients" title="Active ingredients and strengths">
        <ul className="space-y-1">
          {c.activeIngredients.map((ingredient) => (
            <li key={ingredient.name}>
              <span className="font-semibold">{ingredient.name}</span>: {ingredient.strength}
            </li>
          ))}
        </ul>
        <h3 className="pt-2 font-semibold">Forms</h3>
        <BulletList items={c.formsAndStrengths} />
      </Section>

      <Section id="drug-dosing" title="Usual adult dose">
        {c.adultDosing ? (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink-muted">{c.adultDosing.appliesTo}</p>
            <BulletList items={c.adultDosing.doseInstructions} />
            {c.adultDosing.maximum && <p className="font-semibold">{c.adultDosing.maximum}</p>}
            {c.adultDosing.howToTake.length > 0 && <BulletList items={c.adultDosing.howToTake} />}
            {c.adultDosing.duration && <p>{c.adultDosing.duration}</p>}
          </div>
        ) : (
          <p>{DRUG_COPY.noDosing}</p>
        )}
        <h3 className="pt-2 font-semibold">Children</h3>
        <p>{c.childrenNote}</p>
        <p className="rounded-lg bg-brand-soft p-3 text-sm">{DRUG_COPY.alwaysCheckLabel}</p>
      </Section>

      <Section id="drug-packaging" title="Packaging red flags to check">
        {c.brandOwner && (
          <p>
            <span className="font-semibold">Brand owner: </span>
            {c.brandOwner}
          </p>
        )}
        {c.manufacturerNote && <p className="text-ink-muted">{c.manufacturerNote}</p>}
        <BulletList items={c.packagingRedFlags} />
      </Section>

      <Section id="drug-warnings" title="Important warnings">
        <BulletList items={c.keyWarnings} />
      </Section>

      <section aria-labelledby="drug-help" className={`${card} space-y-2 border-2 border-danger`}>
        <h2 id="drug-help" className="text-lg font-bold">
          Get medical help if
        </h2>
        <BulletList items={c.seekHelpIf} />
      </section>

      <NextChecks productName={c.displayName} />

      <details className="text-sm text-ink-muted">
        <summary className="cursor-pointer font-semibold text-ink">Sources</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {c.sources.map((source) => (
            <li key={source.url}>
              <a href={source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                {source.title}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export function AiDrugInfoView({ info }: { info: DrugGeneralInfo }) {
  const name = info.matched_name ?? info.generic_names[0] ?? "This medicine";
  return (
    <div className="space-y-4">
      <p role="note" className="rounded-xl border-2 border-warn bg-warn-soft p-4 font-semibold text-ink">
        {DRUG_COPY.aiBanner}
      </p>
      {info.confidence === "low" && <p className="font-semibold text-warn">{DRUG_COPY.lowConfidence}</p>}

      <section className={`${card} space-y-2`}>
        <StatusBadge tone="warn" label="AI-generated · not reviewed" />
        <h2 className="text-2xl font-bold">{name}</h2>
        {(info.generic_names.length > 0 || info.drug_class) && (
          <p className="text-ink-muted">{[info.generic_names.join(" + "), info.drug_class].filter(Boolean).join(" · ")}</p>
        )}
        {info.used_for && <p>{info.used_for}</p>}
      </section>

      {info.common_forms_and_strengths.length > 0 && (
        <Section id="ai-forms" title="Common forms and strengths">
          <BulletList items={info.common_forms_and_strengths} />
        </Section>
      )}

      <Section id="ai-dosing" title="How much to take">
        <p>{DRUG_COPY.noDosing}</p>
      </Section>

      {(info.packaging_checks.length > 0 || info.brand_owner) && (
        <Section id="ai-packaging" title="Packaging checks">
          {info.brand_owner && (
            <p>
              <span className="font-semibold">Brand owner: </span>
              {info.brand_owner}
            </p>
          )}
          <BulletList items={info.packaging_checks} />
        </Section>
      )}

      {info.important_warnings.length > 0 && (
        <Section id="ai-warnings" title="Important warnings">
          <BulletList items={info.important_warnings} />
        </Section>
      )}

      {info.seek_help_if.length > 0 && (
        <section aria-labelledby="ai-help" className={`${card} space-y-2 border-2 border-danger`}>
          <h2 id="ai-help" className="text-lg font-bold">
            Get medical help if
          </h2>
          <BulletList items={info.seek_help_if} />
        </section>
      )}

      <NextChecks productName={name} />
    </div>
  );
}
