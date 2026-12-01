/**
 * Verdict wording and safety steps. Written to be clear and calm: say what was found and
 * exactly what to do, without alarming people who hold genuine medicine.
 */
import type { StatusTone } from "@/components/ui/status-badge";
import { NAFDAC_COMPLAINTS_LINE } from "@/lib/nafdac/assess";
import type { FactorImpact, FactorSource, SourceStatus, Verdict, VerdictConfidence } from "@/lib/scoring/types";

export interface VerdictDisplay {
  label: string;
  tone: StatusTone;
  headline: string;
  summary: string;
  nextSteps: string[];
}

export const VERDICT_DISPLAY: Record<Verdict, VerdictDisplay> = {
  no_red_flags: {
    label: "No red flags found",
    tone: "ok",
    headline: "We didn't find warning signs",
    summary:
      "Nothing we checked suggests this pack is fake. Good fakes can look identical to real packs, so this is not a guarantee.",
    nextSteps: [
      "Buy medicines only from licensed pharmacies and keep your receipt.",
      "Take the medicine as directed on the label or by your prescriber.",
      "If it doesn't seem to work, or you feel unusual side effects, stop and see a pharmacist or doctor. Tell them where you bought it.",
    ],
  },
  suspicious: {
    label: "Suspicious: verify further",
    tone: "warn",
    headline: "Some things don't look right",
    summary:
      "We found warning signs that need checking. They may have an innocent explanation, but don't take this medicine until a professional has looked at it.",
    nextSteps: [
      "Don't take it yet.",
      "Show the pack, and these results, to a licensed pharmacist.",
      "Check the NAFDAC number on the official NAFDAC Greenbook.",
      "If the pharmacist also has doubts, report it to NAFDAC on " + NAFDAC_COMPLAINTS_LINE + ".",
    ],
  },
  high_risk: {
    label: "High risk: likely counterfeit",
    tone: "danger",
    headline: "Strong signs this may be a fake",
    summary:
      "We found warning signs that are typical of counterfeit medicine. Do not take it.",
    nextSteps: [
      "Do not take this medicine, and don't give it to anyone else.",
      "Keep the pack and any receipt. They are evidence.",
      "Take it back to a licensed pharmacist and ask for a genuine replacement.",
      "Report it to NAFDAC on " + NAFDAC_COMPLAINTS_LINE + ", or at the nearest NAFDAC office.",
      "If you have already taken some and feel unwell, or the illness isn't improving, get medical help now.",
    ],
  },
  incomplete: {
    label: "Not enough to decide",
    tone: "neutral",
    headline: "We need more information",
    summary: "We couldn't check enough of the pack to give a verdict yet.",
    nextSteps: ["Add a clear photo of the pack, and check its NAFDAC number."],
  },
};

export const CONFIDENCE_LABELS: Record<VerdictConfidence, string> = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
};

export const CONFIDENCE_EXPLANATIONS: Record<VerdictConfidence, string> = {
  high: "Based on strong evidence or several independent checks.",
  medium: "Based on some checks. Adding the suggestions below would make it more reliable.",
  low: "Based on limited evidence. Treat this result with caution.",
};

export const SOURCE_LABELS: Record<FactorSource, string> = {
  packaging: "Packaging inspection",
  nafdac: "NAFDAC number",
  dates: "Dates on the pack",
  consistency: "Details match across photos",
};

export const SOURCE_STATUS_DISPLAY: Record<SourceStatus, { label: string; tone: StatusTone }> = {
  clear: { label: "No problems", tone: "ok" },
  concern: { label: "Minor concern", tone: "warn" },
  serious: { label: "Serious concern", tone: "danger" },
  unconfirmed: { label: "Not confirmed", tone: "neutral" },
  not_checked: { label: "Not checked", tone: "neutral" },
};

export const IMPACT_DISPLAY: Record<FactorImpact, { label: string; tone: StatusTone }> = {
  critical: { label: "Critical", tone: "danger" },
  major: { label: "Major", tone: "danger" },
  minor: { label: "Minor", tone: "warn" },
  info: { label: "Note", tone: "neutral" },
  positive: { label: "Good sign", tone: "ok" },
};

export const VERDICT_DISCLAIMER =
  "MediVerify AI looks for warning signs. It cannot test what is inside the pack, and it cannot prove a medicine is genuine. It does not replace a pharmacist, a doctor or NAFDAC.";
