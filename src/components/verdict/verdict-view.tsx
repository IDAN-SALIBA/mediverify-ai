import { StatusBadge } from "@/components/ui/status-badge";
import { card } from "@/components/ui/styles";
import { EMERGENCY_NOTICE } from "@/content/disclaimers";
import {
  CONFIDENCE_EXPLANATIONS,
  CONFIDENCE_LABELS,
  IMPACT_DISPLAY,
  SOURCE_LABELS,
  SOURCE_STATUS_DISPLAY,
  VERDICT_DISCLAIMER,
  VERDICT_DISPLAY,
} from "@/content/verdict-copy";
import type { TrustAssessment, TrustFactor } from "@/lib/scoring/types";
import { THRESHOLDS } from "@/lib/scoring/weights";

const VERDICT_BORDER = {
  no_red_flags: "border-ok",
  suspicious: "border-warn",
  high_risk: "border-danger",
  incomplete: "border-line",
} as const;

const VERDICT_BACKGROUND = {
  no_red_flags: "bg-ok-soft",
  suspicious: "bg-warn-soft",
  high_risk: "bg-danger-soft",
  incomplete: "bg-surface",
} as const;

function FactorRow({ factor }: { factor: TrustFactor }) {
  const display = IMPACT_DISPLAY[factor.impact];
  return (
    <li className="space-y-1 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={display.tone} label={display.label} />
        {factor.points > 0 && <span className="text-sm text-ink-muted">+{factor.points} risk points</span>}
      </div>
      <p className="font-semibold">{factor.title}</p>
      {factor.detail && <p className="text-sm text-ink-muted">{factor.detail}</p>}
    </li>
  );
}

export function VerdictView({ assessment }: { assessment: TrustAssessment }) {
  const display = VERDICT_DISPLAY[assessment.verdict];
  const concerns = assessment.factors.filter((factor) => factor.impact !== "positive");
  const goodSigns = assessment.factors.filter((factor) => factor.impact === "positive");

  return (
    <div className="space-y-4">
      {assessment.alerts.map((alert) => (
        <div
          key={alert.id}
          role="alert"
          className={`rounded-xl border-2 p-4 ${alert.severity === "danger" ? "border-danger bg-danger-soft" : "border-warn bg-warn-soft"}`}
        >
          <p className="text-lg font-bold">{alert.title}</p>
          <p>{alert.detail}</p>
        </div>
      ))}

      <section
        aria-labelledby="verdict-heading"
        className={`space-y-3 rounded-xl border-4 p-4 sm:p-5 ${VERDICT_BORDER[assessment.verdict]} ${VERDICT_BACKGROUND[assessment.verdict]}`}
      >
        <StatusBadge tone={display.tone} label={display.label} />
        <h2 id="verdict-heading" className="text-2xl font-bold">
          {display.headline}
        </h2>
        <p className="text-lg">{display.summary}</p>
        <p className="text-sm">
          <span className="font-semibold">{CONFIDENCE_LABELS[assessment.confidence]}.</span>{" "}
          {CONFIDENCE_EXPLANATIONS[assessment.confidence]}
        </p>
      </section>

      <section aria-labelledby="verdict-next" className={`${card} space-y-2`}>
        <h2 id="verdict-next" className="text-lg font-bold">
          What to do now
        </h2>
        <ol className="list-decimal space-y-1 pl-5">
          {display.nextSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="pt-1 text-sm font-semibold">{EMERGENCY_NOTICE}</p>
      </section>

      <section aria-labelledby="verdict-breakdown" className="space-y-2">
        <h2 id="verdict-breakdown" className="text-lg font-bold">
          How we reached this result
        </h2>
        <ul className={`${card} divide-y divide-line p-0 sm:p-0`}>
          {assessment.sources.map((source) => {
            const status = SOURCE_STATUS_DISPLAY[source.status];
            return (
              <li key={source.source} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <span className="font-semibold">{SOURCE_LABELS[source.source]}</span>
                <span className="flex items-center gap-2">
                  {source.points > 0 && <span className="text-sm text-ink-muted">{source.points} pts</span>}
                  <StatusBadge tone={status.tone} label={status.label} />
                </span>
              </li>
            );
          })}
        </ul>
        <p className="text-sm text-ink-muted">
          Total: {assessment.riskPoints} risk points. {THRESHOLDS.SUSPICIOUS} or more is Suspicious and{" "}
          {THRESHOLDS.HIGH_RISK} or more is High Risk. Some findings are serious enough to mean High Risk on their own.
        </p>
      </section>

      {concerns.length > 0 && (
        <section aria-labelledby="verdict-concerns" className="space-y-2">
          <h2 id="verdict-concerns" className="text-lg font-bold">
            What we found
          </h2>
          <ul className={`${card} divide-y divide-line p-0 sm:p-0`}>
            {concerns.map((factor) => (
              <FactorRow key={factor.id} factor={factor} />
            ))}
          </ul>
        </section>
      )}

      {goodSigns.length > 0 && (
        <details className={card}>
          <summary className="cursor-pointer font-semibold">Good signs ({goodSigns.length})</summary>
          <ul className="mt-2 divide-y divide-line">
            {goodSigns.map((factor) => (
              <FactorRow key={factor.id} factor={factor} />
            ))}
          </ul>
        </details>
      )}

      {assessment.missingEvidence.length > 0 && (
        <section aria-labelledby="verdict-missing" className={`${card} space-y-2 border-brand bg-brand-soft`}>
          <h2 id="verdict-missing" className="text-lg font-bold">
            Make this result more reliable
          </h2>
          <ul className="list-disc space-y-1 pl-5">
            {assessment.missingEvidence.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-sm text-ink-muted">{VERDICT_DISCLAIMER}</p>
    </div>
  );
}
