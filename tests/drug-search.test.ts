import { describe, expect, it } from "vitest";
import { scoreDrug, searchDrugs } from "@/lib/drugs/search";

const augmentin = {
  id: "augmentin",
  content: {
    displayName: "Augmentin",
    aliases: ["Augmentin 625", "Co-amoxiclav"],
    genericName: "Amoxicillin + Clavulanic acid (co-amoxiclav)",
    activeIngredients: [
      { name: "Amoxicillin", strength: "500 mg" },
      { name: "Clavulanic acid", strength: "125 mg" },
    ],
  },
};
const paracetamol = {
  id: "paracetamol",
  content: {
    displayName: "Paracetamol",
    aliases: ["Acetaminophen"],
    genericName: "Paracetamol (acetaminophen)",
    activeIngredients: [{ name: "Paracetamol", strength: "500 mg" }],
  },
};

describe("scoreDrug", () => {
  it("scores exact names and aliases highest", () => {
    expect(scoreDrug("augmentin", augmentin)).toBe(100);
    expect(scoreDrug("Co-amoxiclav", augmentin)).toBe(100);
    expect(scoreDrug("ACETAMINOPHEN", paracetamol)).toBe(100);
  });

  it("tolerates typos and extra words", () => {
    expect(scoreDrug("augmentine", augmentin)).toBe(80);
    expect(scoreDrug("augmentin 1g tablets", augmentin)).toBe(80);
    expect(scoreDrug("augmentin syrup gsk", augmentin)).toBe(60);
  });

  it("treats an ingredient-only match as related, not a direct hit", () => {
    expect(scoreDrug("amoxicillin", augmentin)).toBe(40);
  });

  it("does not match unrelated names", () => {
    expect(scoreDrug("ibuprofen", augmentin)).toBe(0);
    expect(scoreDrug("", augmentin)).toBe(0);
  });
});

describe("searchDrugs", () => {
  it("orders hits by score and drops non-matches", () => {
    const hits = searchDrugs("paracetamol", [augmentin, paracetamol]);
    expect(hits.map((hit) => hit.drug.id)).toEqual(["paracetamol"]);
  });
});
