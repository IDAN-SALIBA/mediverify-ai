import { describe, expect, it } from "vitest";
import { compareProductName, editDistance, tokenizeName, tokensSimilar } from "@/lib/nafdac/name-match";

const coartem = { productName: "Coartem Dispersible Tablets 20/120mg", activeIngredients: ["Artemether", "Lumefantrine"] };
const emzor = { productName: "Emzor Paracetamol 500mg Tablets", activeIngredients: ["Paracetamol"] };
const feroglobin = { productName: "Feroglobin B12 Capsules", activeIngredients: ["Ferrous fumarate", "Vitamin B12"] };

describe("tokenizeName", () => {
  it("drops strengths, dosage forms and short words", () => {
    expect(tokenizeName("Coartem 80/480 mg Tablets")).toEqual(["coartem"]);
  });

  it("strips accents and punctuation", () => {
    expect(tokenizeName("Amoxil-Forté (500mg)")).toEqual(["amoxil", "forte"]);
  });
});

describe("tokensSimilar / editDistance", () => {
  it("tolerates small typos in longer words", () => {
    expect(tokensSimilar("coatem", "coartem")).toBe(true);
    expect(tokensSimilar("augmentine", "augmentin")).toBe(true);
  });

  it("does not match unrelated short words", () => {
    expect(tokensSimilar("emzor", "amzar")).toBe(false);
    expect(tokensSimilar("cat", "car")).toBe(false);
  });

  it("computes edit distance", () => {
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("same", "same")).toBe(0);
  });
});

describe("compareProductName", () => {
  it("matches on the brand name", () => {
    expect(compareProductName("Coartem 80/480", coartem)).toBe("match");
    expect(compareProductName("coatem", coartem)).toBe("match");
  });

  it("reports ingredient-only when only the generic name matches", () => {
    expect(compareProductName("Paracetamol", emzor)).toBe("ingredient_only");
  });

  it("reports none for a different product (the copied-number pattern)", () => {
    expect(compareProductName("Projeanil Proguanil 100mg", feroglobin)).toBe("none");
  });

  it("reports not_provided when no usable name is given", () => {
    expect(compareProductName(undefined, coartem)).toBe("not_provided");
    expect(compareProductName("500mg tablets", coartem)).toBe("not_provided");
  });
});
