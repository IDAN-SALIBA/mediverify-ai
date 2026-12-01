"use client";

import { useEffect, useState } from "react";
import { PackagingFindings } from "@/components/result/packaging-findings";
import { StatusBadge } from "@/components/ui/status-badge";
import { buttonPrimary, buttonSecondary, card } from "@/components/ui/styles";
import { PACKAGING_VIEW_LABELS } from "@/content/packaging-labels";
import { PRECHECK_MESSAGES } from "@/content/photo-guidance";
import type { PackagingAnalysisResponseData } from "@/lib/api/contracts";
import type { ClientError } from "@/lib/api/packaging-client";
import type { PreparedImage } from "@/lib/image/prepare-image";
import type { PrecheckResult } from "@/lib/image/quality-check";

export type ScanStatus =
  | { name: "preparing" }
  | { name: "precheck_failed"; prepared: PreparedImage; precheck: PrecheckResult }
  | { name: "uploading"; prepared: PreparedImage }
  | { name: "done"; prepared: PreparedImage; data: PackagingAnalysisResponseData }
  | { name: "error"; prepared?: PreparedImage; error: ClientError };

export interface Scan {
  id: string;
  declaredLabel: string | null;
  status: ScanStatus;
}

function useObjectUrl(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) {
      setUrl(undefined);
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);
  return url;
}

function summary(scan: Scan): { tone: "ok" | "warn" | "danger" | "neutral"; label: string } {
  const status = scan.status;
  switch (status.name) {
    case "preparing":
      return { tone: "neutral", label: "Preparing…" };
    case "uploading":
      return { tone: "neutral", label: "Checking…" };
    case "precheck_failed":
      return { tone: "warn", label: "Photo may be hard to read" };
    case "error":
      return { tone: "danger", label: "Check didn't finish" };
    case "done": {
      const analysis = status.data.analysis;
      if (!analysis.image_assessment.is_usable) return { tone: "warn", label: "Retake needed" };
      const count = analysis.anomalies.length;
      if (count === 0) return { tone: "ok", label: "No warning signs" };
      const serious = analysis.anomalies.some((anomaly) => anomaly.severity === "critical" || anomaly.severity === "high");
      return { tone: serious ? "danger" : "warn", label: `${count} warning sign${count === 1 ? "" : "s"}` };
    }
  }
}

export function ScanCard({
  scan,
  index,
  onSendAnyway,
  onRetry,
  onRemove,
  onRetake,
}: {
  scan: Scan;
  index: number;
  onSendAnyway: () => void;
  onRetry: () => void;
  onRemove: () => void;
  onRetake: () => void;
}) {
  const prepared = "prepared" in scan.status ? scan.status.prepared : undefined;
  const thumbnail = useObjectUrl(prepared?.blob);
  const badge = summary(scan);
  const status = scan.status;
  const viewLabel =
    status.name === "done" ? PACKAGING_VIEW_LABELS[status.data.analysis.packaging_view] : scan.declaredLabel ?? "Photo";

  return (
    <li className={`${card} space-y-3`}>
      <div className="flex items-start gap-3">
        {thumbnail ? (
          <img src={thumbnail} alt={`Photo ${index + 1}`} className="h-20 w-20 shrink-0 rounded-lg border border-line object-cover" />
        ) : (
          <div aria-hidden="true" className="h-20 w-20 shrink-0 rounded-lg border border-line bg-neutral-soft" />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold">
            Photo {index + 1}: {viewLabel}
          </p>
          <StatusBadge tone={badge.tone} label={badge.label} />
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold text-ink-muted underline underline-offset-4"
          aria-label={`Remove photo ${index + 1}`}
        >
          Remove
        </button>
      </div>

      {status.name === "precheck_failed" && (
        <div className="space-y-2 rounded-lg bg-warn-soft p-3">
          <ul className="list-disc space-y-1 pl-5">
            {status.precheck.issues.map((issue) => (
              <li key={issue}>{PRECHECK_MESSAGES[issue]}</li>
            ))}
          </ul>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className={buttonPrimary} onClick={onRetake}>
              Retake photo
            </button>
            <button type="button" className={buttonSecondary} onClick={onSendAnyway}>
              Check this photo anyway
            </button>
          </div>
        </div>
      )}

      {status.name === "uploading" && (
        <p className="text-sm text-ink-muted">This usually takes 10 to 30 seconds. Please keep this page open.</p>
      )}

      {status.name === "error" && (
        <div className="space-y-2 rounded-lg bg-danger-soft p-3">
          <p>{status.error.message}</p>
          {status.error.retryable && status.prepared && (
            <button type="button" className={buttonSecondary} onClick={onRetry}>
              Try again
            </button>
          )}
        </div>
      )}

      {status.name === "done" && (
        <details open={!status.data.analysis.image_assessment.is_usable}>
          <summary className="cursor-pointer font-semibold text-brand">See what we found on this photo</summary>
          <div className="mt-3">
            <PackagingFindings analysis={status.data.analysis} onRetake={onRetake} showNafdacLink={false} />
          </div>
        </details>
      )}
    </li>
  );
}
