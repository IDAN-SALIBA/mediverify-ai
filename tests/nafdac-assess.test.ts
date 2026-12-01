import { describe, expect, it } from "vitest";
import { assessNafdacNumber } from "@/lib/nafdac/assess";
import { validateNrnFormat } from "@/lib/nafdac/format-rules";
import { createSnapshotRegistry, unavailableRegistry } from "@/lib/nafdac/registry";
import { testSnapshot } from "./fixtures/registry-snapshot";

const registry = createSnapshotRegistry(testSnapshot);
const TODAY = "2026-11-29";

function check(regNo: string, productName?: string, source = registry) {
  const format = validateNrnFormat(regNo);
  return assessNafdacNumber({
    format,
    lookup: format.normalized ? source.lookup(format.normalized) : undefined,
    productName,
    today: TODAY,
  });
}

describe("assessNafdacNumber", () => {
  it("is consistent when registered to a matching, active, in-date product", () => {
    const result = check("a4 1001", "Coartem");
    expect(result.signal).toBe("consistent");
    expect(result.registry.status).toBe("found");
    expect(result.reasons.join(" ")).toMatch(/cannot prove/i);
  });

  it("warns when the number belongs to a different product", () => {
    const result = check("04-6433", "Projeanil Proguanil 100mg");
    expect(result.signal).toBe("warning");
    expect(result.headline).toMatch(/different product/i);
    expect(result.reasons.join(" ")).toContain("Feroglobin");
    expect(result.nextSteps.join(" ")).toContain("0800-1-NAFDAC");
  });

  it("is inconclusive and shows the owner when no product name is given", () => {
    const result = check("04-6433");
    expect(result.signal).toBe("inconclusive");
    expect(result.registry.status === "found" && result.registry.nameComparison).toBe("not_provided");
  });

  it("is inconclusive when only the generic ingredient matches", () => {
    expect(check("A4-4004", "Paracetamol").signal).toBe("inconclusive");
  });

  it("cautions when the matching registration has expired", () => {
    const result = check("B4-2002", "Oldmed");
    expect(result.signal).toBe("caution");
    expect(result.registry.status === "found" && result.registry.matches[0]?.registrationExpired).toBe(true);
  });

  it("cautions when the matching registration is inactive", () => {
    expect(check("B4-3003", "Inactivo").signal).toBe("caution");
  });

  it("never calls a not-found number fake", () => {
    const result = check("A4-9999", "Coartem");
    expect(result.registry.status).toBe("not_found");
    expect(result.signal).toBe("inconclusive");
    expect(result.reasons.join(" ")).toMatch(/does not mean the product is fake/i);
  });

  it("warns for a food/cosmetic series that is not in the register", () => {
    expect(check("01-1234", "Coartem").signal).toBe("warning");
  });

  it("cautions for unusual formats when the registry has no record", () => {
    expect(check("D4-1234").signal).toBe("caution");
  });

  it("falls back to format-only when the registry is unavailable", () => {
    const result = check("A4-1001", "Coartem", unavailableRegistry);
    expect(result.registry.status).toBe("unavailable");
    expect(result.signal).toBe("inconclusive");
  });

  it("asks for the real number when a barcode or date is entered", () => {
    expect(check("6151100012345").signal).toBe("needs_input");
    expect(check("02/2027").signal).toBe("needs_input");
  });

  it("cautions for unreadable input without a registry lookup", () => {
    const result = check("hello");
    expect(result.signal).toBe("caution");
    expect(result.registry.status).toBe("skipped");
  });

  it("always links to the official Greenbook", () => {
    expect(check("A4-1001").officialLookupUrl).toBe("https://greenbook.nafdac.gov.ng/");
  });
});
