import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCatalog, loadCatalogFromDir } from "@/lib/drugs/catalog";
import { contentHash } from "@/lib/drugs/content-hash";
import { buildDrugContent, buildDrugEntry } from "./fixtures/drug-entry";

describe("shipped catalog data", () => {
  it("every file in data/drugs is valid", async () => {
    const { drugs, problems } = await loadCatalogFromDir(path.join(process.cwd(), "data/drugs"));
    expect(problems).toEqual([]);
    expect(drugs.length).toBeGreaterThanOrEqual(3);
  });

  it("no shipped entry has a stale approval", async () => {
    const { drugs } = await loadCatalogFromDir(path.join(process.cwd(), "data/drugs"));
    expect(drugs.filter((drug) => drug.review.state === "stale").map((drug) => drug.entry.id)).toEqual([]);
  });
});

describe("loadCatalogFromDir", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "mv-drugs-"));
  });
  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("skips invalid, mismatched and unknown-key files with a reason", async () => {
    await writeFile(path.join(directory, "broken.json"), "{not json");
    await writeFile(path.join(directory, "wrong-name.json"), JSON.stringify(buildDrugEntry()));
    await writeFile(
      path.join(directory, "testamol.json"),
      JSON.stringify({ ...buildDrugEntry(), content: { ...buildDrugContent(), dose: "2 tablets" } }),
    );
    const { drugs, problems } = await loadCatalogFromDir(directory);
    expect(drugs).toHaveLength(0);
    expect(problems).toHaveLength(3);
  });

  it("reports a missing folder without throwing", async () => {
    const { drugs, problems } = await loadCatalogFromDir(path.join(directory, "nope"));
    expect(drugs).toEqual([]);
    expect(problems[0]).toMatch(/not found/);
  });
});

describe("createCatalog visibility", () => {
  async function loadOne(review: Parameters<typeof buildDrugEntry>[0]) {
    const directory = await mkdtemp(path.join(tmpdir(), "mv-drugs-"));
    await writeFile(path.join(directory, "testamol.json"), JSON.stringify(buildDrugEntry(review)));
    const loaded = await loadCatalogFromDir(directory);
    await rm(directory, { recursive: true, force: true });
    return loaded.drugs;
  }

  it("hides drafts from the public", async () => {
    const catalog = createCatalog(await loadOne({ status: "draft" }), { includeUnreviewed: false });
    expect(catalog.size).toBe(0);
    expect(catalog.search("Testamol").match).toBeNull();
  });

  it("shows drafts in review mode, labelled as drafts", async () => {
    const catalog = createCatalog(await loadOne({ status: "draft" }), { includeUnreviewed: true });
    expect(catalog.search("Testamol").match?.review.state).toBe("draft");
  });

  it("shows approved entries with the reviewer", async () => {
    const drugs = await loadOne({
      status: "approved",
      reviewer: { name: "Pharm. Test", pcnRegistrationNumber: null },
      reviewedAt: "2026-11-29",
      contentHash: contentHash(buildDrugContent()),
      notes: null,
    });
    const match = createCatalog(drugs, { includeUnreviewed: false }).search("testamol forte").match;
    expect(match?.review).toEqual({ state: "approved", reviewerName: "Pharm. Test", reviewedAt: "2026-11-29" });
  });

  it("hides approvals that went stale", async () => {
    const drugs = await loadOne({
      status: "approved",
      reviewer: { name: "Pharm. Test", pcnRegistrationNumber: null },
      reviewedAt: "2026-11-29",
      contentHash: "0".repeat(64),
      notes: null,
    });
    expect(createCatalog(drugs, { includeUnreviewed: false }).size).toBe(0);
  });
});
