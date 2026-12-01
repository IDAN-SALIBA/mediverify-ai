/** Trust Score types. Client-safe. */
import type { PackagingViewValue } from "@/lib/ai/schemas/packaging-analysis";

export type Verdict = "no_red_flags" | "suspicious" | "high_risk" | "incomplete";

export type VerdictConfidence = "low" | "medium" | "high";

export type FactorImpact = "critical" | "major" | "minor" | "positive" | "info";

export type FactorSource = "packaging" | "nafdac" | "dates" | "consistency";

export interface TrustFactor {
  id: string;
  source: FactorSource;
  impact: FactorImpact;
  /** Risk points this factor adds. 0 for positive and informational factors. */
  points: number;
  title: string;
  detail: string;
}

export type SourceStatus = "clear" | "concern" | "serious" | "unconfirmed" | "not_checked";

export interface SourceSummary {
  source: FactorSource;
  status: SourceStatus;
  points: number;
}

export interface TrustAlert {
  id: "expired" | "expires_soon";
  severity: "danger" | "warn";
  title: string;
  detail: string;
}

export interface EvidenceCoverage {
  photos: number;
  usablePhotos: number;
  viewsSeen: PackagingViewValue[];
  batchOrExpirySeen: boolean;
  nafdacChecked: boolean;
  registryMatched: boolean;
}

export interface TrustAssessment {
  verdict: Verdict;
  confidence: VerdictConfidence;
  riskPoints: number;
  factors: TrustFactor[];
  sources: SourceSummary[];
  alerts: TrustAlert[];
  coverage: EvidenceCoverage;
  /** What would make the result more reliable. */
  missingEvidence: string[];
}
