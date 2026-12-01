"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AiDrugInfoView, CatalogDrugView, RelatedDrugs } from "@/components/lookup/drug-views";
import { buttonPrimary, card, fieldInput, fieldLabel } from "@/components/ui/styles";
import { DRUG_COPY } from "@/content/drug-copy";
import { requestDrugInfo } from "@/lib/api/drug-client";
import type { ClientError } from "@/lib/api/packaging-client";
import { MAX_DRUG_QUERY_LENGTH, type DrugLookupResult } from "@/lib/drugs/types";

type State =
  | { name: "idle" }
  | { name: "loading"; query: string }
  | { name: "result"; result: DrugLookupResult }
  | { name: "error"; error: ClientError };

const EXAMPLES = ["Coartem", "Augmentin", "Paracetamol"] as const;

export function DrugSearch({ initialQuery = "" }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [state, setState] = useState<State>({ name: "idle" });
  const controllerRef = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const search = useCallback(async (value: string) => {
    const trimmed = value.trim();
    if (trimmed === "") return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setQuery(trimmed);
    setState({ name: "loading", query: trimmed });
    const url = new URL(window.location.href);
    url.searchParams.set("q", trimmed);
    window.history.replaceState(null, "", url);

    const response = await requestDrugInfo(trimmed, controller.signal);
    if (controller.signal.aborted) return;
    setState(response.ok ? { name: "result", result: response.data } : { name: "error", error: response.error });
    requestAnimationFrame(() => resultRef.current?.focus());
  }, []);

  useEffect(() => {
    if (initialQuery.trim()) void search(initialQuery);
    return () => controllerRef.current?.abort();
  }, [initialQuery, search]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void search(query);
  }

  return (
    <div className="space-y-5">
      <form onSubmit={onSubmit} className={`${card} space-y-3`} role="search">
        <label htmlFor="drug-query" className={fieldLabel}>
          Medicine name
        </label>
        <input
          id="drug-query"
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={MAX_DRUG_QUERY_LENGTH}
          placeholder="e.g. Coartem, Augmentin, Paracetamol"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className={fieldInput}
        />
        <button type="submit" className={buttonPrimary} disabled={state.name === "loading" || query.trim() === ""}>
          {state.name === "loading" ? "Searching…" : "Look up"}
        </button>
        <p className="text-sm text-ink-muted">
          Try:{" "}
          {EXAMPLES.map((example, index) => (
            <span key={example}>
              <button
                type="button"
                onClick={() => void search(example)}
                className="font-semibold text-brand underline underline-offset-4"
              >
                {example}
              </button>
              {index < EXAMPLES.length - 1 ? ", " : ""}
            </span>
          ))}
        </p>
      </form>

      <div ref={resultRef} tabIndex={-1} aria-live="polite" className="space-y-5 outline-none">
        {state.name === "loading" && <p className={`${card} font-semibold`}>Looking up {state.query}…</p>}

        {state.name === "error" && (
          <section className={`${card} space-y-1 border-danger bg-danger-soft`}>
            <h2 className="text-lg font-bold">The search didn&apos;t finish</h2>
            <p>{state.error.message}</p>
          </section>
        )}

        {state.name === "result" && state.result.kind === "catalog" && <CatalogDrugView drug={state.result.drug} />}
        {state.name === "result" && state.result.kind === "ai" && <AiDrugInfoView info={state.result.info} />}
        {state.name === "result" && state.result.kind === "not_recognized" && (
          <section className={`${card} space-y-3`}>
            <h2 className="text-lg font-bold">{DRUG_COPY.notRecognized}</h2>
            <p>Check the spelling on the pack, or try the generic name (the active ingredient).</p>
            {state.result.suggestions.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold">Did you mean:</p>
                <ul className="flex flex-wrap gap-2">
                  {state.result.suggestions.map((suggestion) => (
                    <li key={suggestion}>
                      <button
                        type="button"
                        onClick={() => void search(suggestion)}
                        className="min-h-11 rounded-full border border-brand px-4 py-2 text-sm font-semibold text-brand hover:bg-brand-soft"
                      >
                        {suggestion}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {state.name === "result" && <RelatedDrugs related={state.result.related} onSelect={(name) => void search(name)} />}
      </div>
    </div>
  );
}
