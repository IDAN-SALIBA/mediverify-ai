"use client";

import { useState } from "react";
import { StatusBadge } from "@/components/ui/status-badge";
import { buttonSecondary, card } from "@/components/ui/styles";
import {
  NAFDAC_HELP,
  NAME_MATCH_LABELS,
  REGISTRY_STATUS_LABELS,
  SERIES_FAMILY_LABELS,
  SIGNAL_DISPLAY,
} from "@/content/nafdac-copy";
import type { NafdacCheckResult, RegistryMatch } from "@/lib/nafdac/types";

const SIGNAL_BORDER: Record<NafdacCheckResult["signal"], string> = {
  consistent: "border-ok",
  inconclusive: "border-line",
  caution: "border-warn",
  warning: "border-danger",
  needs_input: "border-line",
};

function formatDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Snapshot data is external input: only link to the official Greenbook host over HTTPS. */
function safeGreenbookUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "greenbook.nafdac.gov.ng" ? url.toString() : null;
  } catch {
    return null;
  }
}

function MatchCard({ match }: { match: RegistryMatch }) {
  const detailUrl = safeGreenbookUrl(match.detailUrl);
  const rows: Array<[string, string | null]> = [
    ["Active ingredients", match.activeIngredients.length > 0 ? match.activeIngredients.join(", ") : null],
    ["Strength", match.strength],
    ["Form", match.dosageForm],
    ["Manufacturer", match.manufacturer],
    ["Applicant", match.applicant],
    ["Registration status", REGISTRY_STATUS_LABELS[match.status]],
    ["Registration expires", formatDate(match.expiresAt)],
  ];

  const nameTone =
    match.nameMatch === "match" ? "ok" : match.nameMatch === "none" ? "danger" : "neutral";

  return (
    <li className={`${card} space-y-2`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-bold">{match.productName}</h3>
        <StatusBadge tone={nameTone} label={NAME_MATCH_LABELS[match.nameMatch]} />
      </div>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[11rem_1fr]">
        {rows
          .filter((row): row is [string, string] => row[1] !== null)
          .map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="font-semibold text-ink-muted">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
      </dl>
      {match.registrationExpired && (
        <p className="text-sm font-semibold text-warn">This registration is past its expiry date in our copy of the register.</p>
      )}
      {detailUrl && (
        <a
          href={detailUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block text-sm font-semibold text-brand underline underline-offset-4"
        >
          View this entry on the NAFDAC Greenbook
        </a>
      )}
    </li>
  );
}

export function NafdacResult({ result }: { result: NafdacCheckResult }) {
  const [copied, setCopied] = useState(false);
  const display = SIGNAL_DISPLAY[result.signal];
  const { format, registry } = result;

  async function copyNumber() {
    if (!format.normalized) return;
    try {
      await navigator.clipboard.writeText(format.normalized);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className={`${card} space-y-3 border-2 ${SIGNAL_BORDER[result.signal]}`}>
        <StatusBadge tone={display.tone} label={display.label} />
        <h2 className="text-xl font-bold">{result.headline}</h2>
        {format.normalized && (
          <p>
            <span className="text-ink-muted">Number checked: </span>
            <span className="font-mono text-lg font-bold">{format.normalized}</span>
          </p>
        )}
        <ul className="list-disc space-y-1 pl-5">
          {result.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </section>

      {result.nextSteps.length > 0 && (
        <section aria-labelledby="nafdac-next-steps" className={`${card} space-y-2`}>
          <h2 id="nafdac-next-steps" className="text-lg font-bold">
            What to do next
          </h2>
          <ol className="list-decimal space-y-1 pl-5">
            {result.nextSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>
      )}

      {registry.status === "found" && (
        <section aria-labelledby="nafdac-registered-to" className="space-y-2">
          <h2 id="nafdac-registered-to" className="text-lg font-bold">
            Registered to
          </h2>
          <ul className="space-y-3">
            {registry.matches.map((match, index) => (
              <MatchCard key={`${match.productName}-${index}`} match={match} />
            ))}
          </ul>
        </section>
      )}

      {format.family && format.normalized && (
        <section aria-labelledby="nafdac-series" className={`${card} space-y-1 text-sm`}>
          <h2 id="nafdac-series" className="font-bold">
            About this number
          </h2>
          <p>
            Series <span className="font-mono font-semibold">{format.series}</span>:{" "}
            {SERIES_FAMILY_LABELS[format.family]}
            {format.isListing ? " (listed product)" : ""}
          </p>
          <p className="text-ink-muted">{NAFDAC_HELP.seriesCaveat}</p>
        </section>
      )}

      <section className={`${card} space-y-3`}>
        <p className="text-sm text-ink-muted">
          {registry.status === "found" || registry.status === "not_found"
            ? `Checked against our copy of NAFDAC's register from ${formatDate(registry.capturedAt)}. `
            : ""}
          Always confirm on NAFDAC&apos;s official Greenbook.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <a
            href={result.officialLookupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-brand px-5 py-3 text-base font-semibold text-white hover:bg-brand-strong"
          >
            Open NAFDAC Greenbook
          </a>
          {format.normalized && (
            <button type="button" className={buttonSecondary} onClick={() => void copyNumber()}>
              {copied ? "Number copied" : "Copy number to search"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
