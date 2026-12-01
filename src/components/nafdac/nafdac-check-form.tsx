"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { NafdacResult } from "@/components/nafdac/nafdac-result";
import { buttonPrimary, card, fieldInput, fieldLabel } from "@/components/ui/styles";
import { NAFDAC_HELP } from "@/content/nafdac-copy";
import { MAX_NRN_INPUT_LENGTH, MAX_PRODUCT_NAME_LENGTH } from "@/lib/api/contracts";
import { requestNafdacCheck } from "@/lib/api/nafdac-client";
import type { ClientError } from "@/lib/api/packaging-client";
import { validateNrnFormat } from "@/lib/nafdac/format-rules";
import type { NafdacCheckResult } from "@/lib/nafdac/types";

type State =
  | { name: "idle" }
  | { name: "checking" }
  | { name: "result"; result: NafdacCheckResult }
  | { name: "error"; error: ClientError };

export function NafdacCheckForm({
  initialRegNo = "",
  initialProductName = "",
}: {
  initialRegNo?: string;
  initialProductName?: string;
}) {
  const [regNo, setRegNo] = useState(initialRegNo);
  const [productName, setProductName] = useState(initialProductName);
  const [touched, setTouched] = useState(initialRegNo !== "");
  const [state, setState] = useState<State>({ name: "idle" });
  const resultRef = useRef<HTMLDivElement>(null);

  // Instant, offline feedback while typing: the format rules run in the browser.
  const liveFormat = useMemo(() => validateNrnFormat(regNo), [regNo]);
  const showHint = touched && regNo.trim() !== "";
  const hintMessage =
    liveFormat.looksLike === "barcode" || liveFormat.looksLike === "date" || !liveFormat.normalized
      ? liveFormat.findings[0]?.message
      : liveFormat.normalized !== regNo.trim().toUpperCase()
        ? `We'll check this as ${liveFormat.normalized}.`
        : null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    if (regNo.trim() === "") return;

    setState({ name: "checking" });
    const response = await requestNafdacCheck(regNo, productName);
    setState(response.ok ? { name: "result", result: response.data } : { name: "error", error: response.error });
    requestAnimationFrame(() => resultRef.current?.focus());
  }

  return (
    <div className="space-y-5">
      <form onSubmit={(event) => void onSubmit(event)} className={`${card} space-y-4`} noValidate>
        <div>
          <label htmlFor="nafdac-reg-no" className={fieldLabel}>
            NAFDAC Reg. No.
          </label>
          <input
            id="nafdac-reg-no"
            type="text"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            maxLength={MAX_NRN_INPUT_LENGTH}
            placeholder="e.g. A4-1234"
            value={regNo}
            onChange={(event) => setRegNo(event.target.value)}
            onBlur={() => setTouched(true)}
            aria-describedby="nafdac-reg-no-help nafdac-reg-no-hint"
            className={`${fieldInput} font-mono text-lg uppercase`}
          />
          <p id="nafdac-reg-no-help" className="mt-1 text-sm text-ink-muted">
            {NAFDAC_HELP.whereToFind}
          </p>
          <p id="nafdac-reg-no-hint" aria-live="polite" className="mt-1 text-sm font-semibold text-ink">
            {showHint && hintMessage ? hintMessage : ""}
          </p>
        </div>

        <div>
          <label htmlFor="nafdac-product-name" className={fieldLabel}>
            Medicine name on the pack <span className="font-normal text-ink-muted">(recommended)</span>
          </label>
          <input
            id="nafdac-product-name"
            type="text"
            autoComplete="off"
            maxLength={MAX_PRODUCT_NAME_LENGTH}
            placeholder="e.g. Coartem"
            value={productName}
            onChange={(event) => setProductName(event.target.value)}
            className={fieldInput}
          />
          <p className="mt-1 text-sm text-ink-muted">
            We use it to check the number really belongs to this medicine, the most common trick used by fakes.
          </p>
        </div>

        <button type="submit" className={buttonPrimary} disabled={state.name === "checking" || regNo.trim() === ""}>
          {state.name === "checking" ? "Checking…" : "Check number"}
        </button>
        <p className="text-sm text-ink-muted">{NAFDAC_HELP.formatCaveat}</p>
      </form>

      <div ref={resultRef} tabIndex={-1} aria-live="polite" className="outline-none">
        {state.name === "result" && <NafdacResult result={state.result} />}
        {state.name === "error" && (
          <section className={`${card} space-y-1 border-danger bg-danger-soft`}>
            <h2 className="text-lg font-bold">The check didn&apos;t finish</h2>
            <p>{state.error.message}</p>
          </section>
        )}
      </div>
    </div>
  );
}
