"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { ScanCard, type Scan, type ScanStatus } from "@/components/check/scan-card";
import { NafdacResult } from "@/components/nafdac/nafdac-result";
import { buttonPrimary, buttonSecondary, card, fieldInput, fieldLabel } from "@/components/ui/styles";
import { VerdictView } from "@/components/verdict/verdict-view";
import { PHOTO_TIPS } from "@/content/photo-guidance";
import { NAFDAC_HELP } from "@/content/nafdac-copy";
import {
  DECLARED_VIEW_OPTIONS,
  MAX_NRN_INPUT_LENGTH,
  MAX_PRODUCT_NAME_LENGTH,
  USER_ERROR_MESSAGES,
  type DeclaredView,
} from "@/lib/api/contracts";
import { requestNafdacCheck } from "@/lib/api/nafdac-client";
import { requestPackagingAnalysis, type ClientError } from "@/lib/api/packaging-client";
import type { PackagingAnalysis } from "@/lib/ai/schemas/packaging-analysis";
import { prepareImage, type PreparedImage } from "@/lib/image/prepare-image";
import { assessImageQuality } from "@/lib/image/quality-check";
import type { NafdacCheckResult } from "@/lib/nafdac/types";
import { assessTrust } from "@/lib/scoring/trust-score";

const MAX_PHOTOS = 4;

type NafdacState =
  | { name: "idle" }
  | { name: "checking" }
  | { name: "done"; result: NafdacCheckResult }
  | { name: "error"; error: ClientError };

/** The user's local calendar date, YYYY-MM-DD, for expiry checks. */
function localToday(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function StepHeading({ number, title, hint }: { number: number; title: string; hint?: string }) {
  return (
    <div className="flex gap-3">
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand font-bold text-white"
      >
        {number}
      </span>
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        {hint && <p className="text-sm text-ink-muted">{hint}</p>}
      </div>
    </div>
  );
}

export function GuidedCheck() {
  const [productName, setProductName] = useState("");
  const [declaredView, setDeclaredView] = useState<DeclaredView | "">("");
  const [scans, setScans] = useState<Scan[]>([]);
  const [nafdacInput, setNafdacInput] = useState("");
  const [nafdacFromPhoto, setNafdacFromPhoto] = useState(false);
  const [nafdacEdited, setNafdacEdited] = useState(false);
  const [nafdac, setNafdac] = useState<NafdacState>({ name: "idle" });

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const controllersRef = useRef(new Map<string, AbortController>());
  const replaceTargetRef = useRef<string | null>(null);
  const nextIdRef = useRef(1);

  useEffect(() => {
    const controllers = controllersRef.current;
    return () => controllers.forEach((controller) => controller.abort());
  }, []);

  const doneAnalyses = useMemo(
    () =>
      scans
        .map((scan) => (scan.status.name === "done" ? scan.status.data.analysis : null))
        .filter((analysis): analysis is PackagingAnalysis => analysis !== null),
    [scans],
  );

  // Pre-fill the NAFDAC number from the first photo that shows one, unless the user typed their own.
  useEffect(() => {
    if (nafdacEdited) return;
    const printed = doneAnalyses
      .filter((analysis) => analysis.image_assessment.is_usable)
      .map((analysis) => analysis.regulatory_and_batch.nafdac_reg_no)
      .find((field) => field.value && (field.legibility === "clear" || field.legibility === "partial"));
    if (printed?.value && printed.value !== nafdacInput) {
      setNafdacInput(printed.value.slice(0, MAX_NRN_INPUT_LENGTH));
      setNafdacFromPhoto(true);
    }
  }, [doneAnalyses, nafdacEdited, nafdacInput]);

  const productNameFromPhotos = useMemo(
    () =>
      doneAnalyses
        .map((analysis) => analysis.product_identification.product_name)
        .find((field) => field.value && field.legibility === "clear")?.value ?? undefined,
    [doneAnalyses],
  );

  const assessment = useMemo(
    () =>
      assessTrust({
        packaging: doneAnalyses,
        nafdac: nafdac.name === "done" ? nafdac.result : null,
        today: localToday(),
      }),
    [doneAnalyses, nafdac],
  );
  const hasEvidence = doneAnalyses.length > 0 || nafdac.name === "done";

  function setStatus(id: string, status: ScanStatus) {
    setScans((previous) => previous.map((scan) => (scan.id === id ? { ...scan, status } : scan)));
  }

  async function upload(id: string, prepared: PreparedImage) {
    controllersRef.current.get(id)?.abort();
    const controller = new AbortController();
    controllersRef.current.set(id, controller);
    setStatus(id, { name: "uploading", prepared });

    const result = await requestPackagingAnalysis({
      image: prepared.blob,
      productName: productName.trim() || undefined,
      declaredView: declaredView || undefined,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    controllersRef.current.delete(id);
    setStatus(id, result.ok ? { name: "done", prepared, data: result.data } : { name: "error", prepared, error: result.error });
  }

  async function processFile(file: File) {
    const replaceId = replaceTargetRef.current;
    replaceTargetRef.current = null;
    const label = DECLARED_VIEW_OPTIONS.find((option) => option.value === declaredView)?.label ?? null;

    let id: string;
    if (replaceId) {
      id = replaceId;
      controllersRef.current.get(id)?.abort();
      setScans((previous) =>
        previous.map((scan) => (scan.id === id ? { ...scan, declaredLabel: label, status: { name: "preparing" } } : scan)),
      );
    } else {
      id = `scan-${nextIdRef.current++}`;
      setScans((previous) => [...previous, { id, declaredLabel: label, status: { name: "preparing" } }]);
    }

    let prepared: PreparedImage;
    try {
      prepared = await prepareImage(file);
    } catch {
      setStatus(id, {
        name: "error",
        error: { code: "IMAGE_UNREADABLE", message: USER_ERROR_MESSAGES.IMAGE_UNREADABLE, retryable: false },
      });
      return;
    }

    const precheck = assessImageQuality(prepared.analysisSample);
    if (!precheck.passed) {
      setStatus(id, { name: "precheck_failed", prepared, precheck });
      return;
    }
    await upload(id, prepared);
  }

  function onFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void processFile(file);
    else replaceTargetRef.current = null;
  }

  function removeScan(id: string) {
    controllersRef.current.get(id)?.abort();
    controllersRef.current.delete(id);
    setScans((previous) => previous.filter((scan) => scan.id !== id));
  }

  function retakeScan(id: string) {
    replaceTargetRef.current = id;
    cameraInputRef.current?.click();
  }

  async function checkNafdac() {
    if (nafdacInput.trim() === "") return;
    setNafdac({ name: "checking" });
    const response = await requestNafdacCheck(nafdacInput, productName.trim() || productNameFromPhotos);
    setNafdac(response.ok ? { name: "done", result: response.data } : { name: "error", error: response.error });
  }

  const canAddPhoto = scans.length < MAX_PHOTOS;
  const busy = scans.some((scan) => scan.status.name === "preparing" || scan.status.name === "uploading");

  return (
    <div className="space-y-6">
      <section className={`${card} space-y-3`} aria-label="Step 1: the medicine">
        <StepHeading number={1} title="Which medicine is it?" hint="Optional, but it helps us compare the details." />
        <label htmlFor="guided-product" className="sr-only">
          Medicine name
        </label>
        <input
          id="guided-product"
          type="text"
          autoComplete="off"
          maxLength={MAX_PRODUCT_NAME_LENGTH}
          placeholder="e.g. Coartem 80/480"
          value={productName}
          onChange={(event) => setProductName(event.target.value)}
          className={fieldInput}
        />
      </section>

      <section className={`${card} space-y-4`} aria-label="Step 2: photos">
        <StepHeading
          number={2}
          title="Photograph the pack"
          hint={`Add up to ${MAX_PHOTOS} photos, one side at a time. Box and blister together give the best result.`}
        />

        {scans.length > 0 && (
          <ul className="space-y-3">
            {scans.map((scan, index) => (
              <ScanCard
                key={scan.id}
                scan={scan}
                index={index}
                onRemove={() => removeScan(scan.id)}
                onRetake={() => retakeScan(scan.id)}
                onSendAnyway={() => {
                  if (scan.status.name === "precheck_failed") void upload(scan.id, scan.status.prepared);
                }}
                onRetry={() => {
                  if (scan.status.name === "error" && scan.status.prepared) void upload(scan.id, scan.status.prepared);
                }}
              />
            ))}
          </ul>
        )}

        {canAddPhoto ? (
          <div className="space-y-3">
            <div>
              <label htmlFor="guided-view" className={fieldLabel}>
                Which side is this? <span className="font-normal text-ink-muted">(optional)</span>
              </label>
              <select
                id="guided-view"
                value={declaredView}
                onChange={(event) => setDeclaredView(event.target.value as DeclaredView | "")}
                className={fieldInput}
              >
                <option value="">Not sure</option>
                {DECLARED_VIEW_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <button type="button" className={buttonPrimary} onClick={() => cameraInputRef.current?.click()}>
                {scans.length === 0 ? "Take a photo" : "Take another photo"}
              </button>
              <button type="button" className={buttonSecondary} onClick={() => galleryInputRef.current?.click()}>
                Choose from gallery
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">You&apos;ve added the maximum of {MAX_PHOTOS} photos. Remove one to add another.</p>
        )}

        {scans.length === 0 && (
          <details className="text-ink-muted">
            <summary className="cursor-pointer font-semibold text-ink">Tips for a good photo</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {PHOTO_TIPS.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </details>
        )}

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={onFileChosen}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={onFileChosen}
        />
      </section>

      <section className={`${card} space-y-3`} aria-label="Step 3: NAFDAC number">
        <StepHeading number={3} title="Check the NAFDAC number" hint={NAFDAC_HELP.whereToFind} />
        <label htmlFor="guided-nafdac" className="sr-only">
          NAFDAC Reg. No.
        </label>
        <input
          id="guided-nafdac"
          type="text"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={MAX_NRN_INPUT_LENGTH}
          placeholder="e.g. A4-1234"
          value={nafdacInput}
          onChange={(event) => {
            setNafdacInput(event.target.value);
            setNafdacEdited(true);
            setNafdacFromPhoto(false);
            // A changed number makes the previous check out of date.
            if (nafdac.name !== "idle") setNafdac({ name: "idle" });
          }}
          className={`${fieldInput} font-mono text-lg uppercase`}
        />
        {nafdacFromPhoto && (
          <p className="text-sm font-semibold">Read from your photo. Check it matches the number printed on the pack.</p>
        )}
        <button
          type="button"
          className={buttonPrimary}
          disabled={nafdac.name === "checking" || nafdacInput.trim() === ""}
          onClick={() => void checkNafdac()}
        >
          {nafdac.name === "checking" ? "Checking…" : "Check number"}
        </button>
        {nafdac.name === "error" && <p className="rounded-lg bg-danger-soft p-3">{nafdac.error.message}</p>}
        {nafdac.name === "done" && (
          <details>
            <summary className="cursor-pointer font-semibold text-brand">See the NAFDAC check details</summary>
            <div className="mt-3">
              <NafdacResult result={nafdac.result} />
            </div>
          </details>
        )}
      </section>

      <div aria-live="polite" className="space-y-3">
        <div className="flex gap-3">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand font-bold text-white"
          >
            4
          </span>
          <h2 className="text-lg font-bold">Your result</h2>
        </div>
        {busy && <p className="text-sm text-ink-muted">Still checking a photo. The result will update when it finishes.</p>}
        {hasEvidence ? (
          <VerdictView assessment={assessment} />
        ) : (
          <p className={`${card} text-ink-muted`}>Add a photo or check a NAFDAC number to see your result here.</p>
        )}
      </div>
    </div>
  );
}
