import Link from "next/link";
import { card } from "@/components/ui/styles";

const STEPS = [
  {
    title: "Photograph the pack",
    body: "Take a clear photo of the box, blister pack or label. The side showing the batch number and expiry date helps most.",
  },
  {
    title: "We inspect the details",
    body: "MediVerify looks for warning signs that copied barcodes miss: spelling mistakes, mismatched fonts, poor printing, missing batch or expiry details and broken seals.",
  },
  {
    title: "Know what to do next",
    body: "You get a plain-language report of what we found and what to check before taking the medicine.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h1 className="text-3xl font-bold leading-tight">Check your medicine before you take it</h1>
        <p className="text-lg text-ink-muted">
          Fake medicines often copy real barcodes, but their packaging still gives them away. Snap a photo and we&apos;ll
          help you spot the warning signs.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link
            href="/check"
            className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-brand px-5 py-3 text-lg font-semibold text-white hover:bg-brand-strong"
          >
            Check a medicine
          </Link>
          <Link
            href="/nafdac"
            className="inline-flex min-h-12 w-full items-center justify-center rounded-lg border-2 border-brand bg-surface px-5 py-3 text-lg font-semibold text-brand hover:bg-brand-soft"
          >
            Check a NAFDAC number
          </Link>
          <Link
            href="/lookup"
            className="inline-flex min-h-12 w-full items-center justify-center rounded-lg border-2 border-brand bg-surface px-5 py-3 text-lg font-semibold text-brand hover:bg-brand-soft sm:col-span-2"
          >
            Look up a medicine
          </Link>
        </div>
      </section>

      <section aria-labelledby="how-it-works" className="space-y-3">
        <h2 id="how-it-works" className="text-xl font-bold">
          How it works
        </h2>
        <ol className="space-y-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className={`${card} flex gap-3`}>
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft font-bold text-brand-strong"
              >
                {index + 1}
              </span>
              <div>
                <h3 className="font-semibold">{step.title}</h3>
                <p className="text-ink-muted">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <p className="text-sm text-ink-muted">
        Your photos are checked and then discarded. We don&apos;t store them.
      </p>
    </div>
  );
}
