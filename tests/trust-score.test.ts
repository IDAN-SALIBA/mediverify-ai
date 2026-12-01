import { describe, expect, it } from "vitest";
import type { PackagingAnalysis, PackagingAnomaly } from "@/lib/ai/schemas/packaging-analysis";
import { assessNafdacNumber } from "@/lib/nafdac/assess";
import { validateNrnFormat } from "@/lib/nafdac/format-rules";
import type { RegistryLookupResult, RegistryRecord } from "@/lib/nafdac/registry";
import { assessTrust } from "@/lib/scoring/trust-score";
import { buildUnusableAnalysis, buildValidAnalysis } from "./fixtures/packaging-analysis";

const TODAY = "2026-11-29";

/** A usable photo of the box side with batch, expiry and NRN, and no anomalies. */
function cleanBoxSide(): PackagingAnalysis {
  const analysis = buildValidAnalysis();
  return {
    ...analysis,
    checks: analysis.checks.map((check) => ({ ...check, status: "no_concern" as const })),
    anomalies: [],
  };
}

function cleanBlister(): PackagingAnalysis {
  const analysis = cleanBoxSide();
  return { ...analysis, packaging_view: "blister_pack_back" };
}

function withAnomaly(anomaly: Partial<PackagingAnomaly>): PackagingAnalysis {
  return {
    ...cleanBoxSide(),
    anomalies: [
      {
        category: "print_and_color_quality",
        severity: "high",
        confidence: "high",
        basis: "directly_observed",
        description: "Fine text is blurred while the photo is sharp.",
        location: "ingredients panel",
        ...anomaly,
      },
    ],
  };
}

const coartemRecord: RegistryRecord = {
  nrn: "A4-1234",
  productName: "Coartem Tablets",
  activeIngredients: ["Artemether", "Lumefantrine"],
  strength: null,
  dosageForm: null,
  manufacturer: "Novartis Pharma AG",
  applicant: null,
  status: "active",
  approvedAt: null,
  expiresAt: "2030-01-01",
  detailUrl: null,
};

function nafdac(regNo: string, productName: string | undefined, records: RegistryRecord[] | null) {
  const format = validateNrnFormat(regNo);
  const lookup: RegistryLookupResult | undefined = !format.normalized
    ? undefined
    : records === null
      ? { available: false }
      : { available: true, capturedAt: "2026-10-02", records };
  return assessNafdacNumber({ format, lookup, productName, today: TODAY });
}

describe("assessTrust: verdicts", () => {
  it("is incomplete with no evidence", () => {
    const result = assessTrust({ packaging: [], nafdac: null, today: TODAY });
    expect(result.verdict).toBe("incomplete");
    expect(result.confidence).toBe("low");
    expect(result.missingEvidence.join(" ")).toMatch(/photo/i);
  });

  it("is incomplete when every photo was unusable", () => {
    expect(assessTrust({ packaging: [buildUnusableAnalysis()], nafdac: null, today: TODAY }).verdict).toBe("incomplete");
  });

  it("finds no red flags on one clean photo, with low confidence and a nudge to check NAFDAC", () => {
    const result = assessTrust({ packaging: [cleanBoxSide()], nafdac: null, today: TODAY });
    expect(result.verdict).toBe("no_red_flags");
    expect(result.confidence).toBe("low");
    expect(result.missingEvidence.join(" ")).toMatch(/NAFDAC/);
  });

  it("gives high confidence only with two clean photos and a matching registration", () => {
    const result = assessTrust({
      packaging: [cleanBoxSide(), cleanBlister()],
      nafdac: nafdac("A4-1234", "Coartem", [coartemRecord]),
      today: TODAY,
    });
    expect(result.verdict).toBe("no_red_flags");
    expect(result.confidence).toBe("high");
    expect(result.riskPoints).toBe(0);
    expect(result.factors.some((factor) => factor.id === "consistency-batch-match")).toBe(true);
  });

  it("is high risk for a clearly misspelt name seen directly on the pack", () => {
    const result = assessTrust({ packaging: [buildValidAnalysis()], nafdac: null, today: TODAY });
    expect(result.verdict).toBe("high_risk");
    expect(result.confidence).toBe("high");
    expect(result.factors[0]?.impact).toBe("critical");
  });

  it("is suspicious for one high-severity finding", () => {
    const result = assessTrust({ packaging: [withAnomaly({})], nafdac: null, today: TODAY });
    expect(result.verdict).toBe("suspicious");
    expect(result.riskPoints).toBe(30);
  });

  it("does not let a memory-based comparison alone trigger high risk", () => {
    const result = assessTrust({
      packaging: [withAnomaly({ severity: "critical", confidence: "medium", basis: "compared_to_reference_knowledge" })],
      nafdac: null,
      today: TODAY,
    });
    expect(result.verdict).toBe("suspicious");
    expect(result.riskPoints).toBe(21);
  });

  it("adds up several medium findings into high risk", () => {
    const analysis = withAnomaly({ severity: "high" });
    analysis.anomalies.push({ ...analysis.anomalies[0]!, category: "typography" });
    expect(assessTrust({ packaging: [analysis], nafdac: null, today: TODAY }).verdict).toBe("high_risk");
  });

  it("is high risk when the NAFDAC number belongs to a different product", () => {
    const result = assessTrust({
      packaging: [cleanBoxSide()],
      nafdac: nafdac("A4-1234", "Projeanil", [coartemRecord]),
      today: TODAY,
    });
    expect(result.verdict).toBe("high_risk");
    expect(result.sources.find((source) => source.source === "nafdac")?.status).toBe("serious");
  });

  it("is suspicious for a NAFDAC caution, such as an unusual format not in the register", () => {
    const result = assessTrust({ packaging: [cleanBoxSide()], nafdac: nafdac("D4-1234", undefined, []), today: TODAY });
    expect(result.verdict).toBe("suspicious");
  });
});

describe("assessTrust: dates and consistency", () => {
  it("raises an expiry alert without calling the pack fake", () => {
    const expired = cleanBoxSide();
    expired.regulatory_and_batch = { ...expired.regulatory_and_batch, expiry_date: { value: "EXP 08/2026", legibility: "clear" } };
    const result = assessTrust({ packaging: [expired], nafdac: null, today: TODAY });
    expect(result.alerts.map((alert) => alert.id)).toEqual(["expired"]);
    expect(result.verdict).toBe("no_red_flags");
    expect(result.sources.find((source) => source.source === "dates")?.status).toBe("serious");
  });

  it("warns when a pack expires within 30 days", () => {
    const soon = cleanBoxSide();
    soon.regulatory_and_batch = { ...soon.regulatory_and_batch, expiry_date: { value: "15/12/2026", legibility: "clear" } };
    expect(assessTrust({ packaging: [soon], nafdac: null, today: TODAY }).alerts[0]?.id).toBe("expires_soon");
  });

  it("flags a manufacturing date in the future", () => {
    const future = cleanBoxSide();
    future.regulatory_and_batch = {
      ...future.regulatory_and_batch,
      manufacturing_date: { value: "05/2027", legibility: "clear" },
      expiry_date: { value: "05/2029", legibility: "clear" },
    };
    const result = assessTrust({ packaging: [future], nafdac: null, today: TODAY });
    expect(result.verdict).toBe("suspicious");
    expect(result.factors.some((factor) => factor.id === "dates-manufactured-future")).toBe(true);
  });

  it("combines a future manufacturing date with an impossible expiry into high risk", () => {
    const impossible = cleanBoxSide();
    impossible.regulatory_and_batch = {
      ...impossible.regulatory_and_batch,
      manufacturing_date: { value: "05/2027", legibility: "clear" },
    };
    const result = assessTrust({ packaging: [impossible], nafdac: null, today: TODAY });
    expect(result.factors.some((factor) => factor.id === "dates-expiry-before-manufacture")).toBe(true);
    expect(result.verdict).toBe("high_risk");
  });

  it("is high risk when clearly read batch numbers differ between box and blister", () => {
    const blister = cleanBlister();
    blister.regulatory_and_batch = { ...blister.regulatory_and_batch, batch_or_lot_number: { value: "ZX9981", legibility: "clear" } };
    expect(assessTrust({ packaging: [cleanBoxSide(), blister], nafdac: null, today: TODAY }).verdict).toBe("high_risk");
  });

  it("is only suspicious when batch numbers differ by one character (possible misread)", () => {
    const blister = cleanBlister();
    blister.regulatory_and_batch = { ...blister.regulatory_and_batch, batch_or_lot_number: { value: "KT0128", legibility: "clear" } };
    const result = assessTrust({ packaging: [cleanBoxSide(), blister], nafdac: null, today: TODAY });
    expect(result.verdict).toBe("suspicious");
    expect(result.riskPoints).toBe(20);
  });

  it("ignores batch formatting differences such as 'Batch No:' and spaces", () => {
    const blister = cleanBlister();
    blister.regulatory_and_batch = { ...blister.regulatory_and_batch, batch_or_lot_number: { value: "Batch No: KT 0123", legibility: "clear" } };
    expect(assessTrust({ packaging: [cleanBoxSide(), blister], nafdac: null, today: TODAY }).riskPoints).toBe(0);
  });

  it("flags different product names on different photos", () => {
    const blister = cleanBlister();
    blister.product_identification = { ...blister.product_identification, product_name: { value: "Lonart", legibility: "clear" } };
    const result = assessTrust({ packaging: [cleanBoxSide(), blister], nafdac: null, today: TODAY });
    expect(result.factors.some((factor) => factor.id === "consistency-product-name")).toBe(true);
    expect(result.verdict).toBe("suspicious");
  });

  it("flags a checked NAFDAC number that differs from the printed one", () => {
    const result = assessTrust({
      packaging: [cleanBoxSide()],
      nafdac: nafdac("A4-9999", "Coartem", []),
      today: TODAY,
    });
    expect(result.factors.some((factor) => factor.id === "consistency-nrn")).toBe(true);
    expect(result.verdict).toBe("suspicious");
  });
});
