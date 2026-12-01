import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalJson, contentFingerprint, contentHash } from "@/lib/drugs/content-hash";
import { evaluateReview } from "@/lib/drugs/review";
import { buildDrugContent, buildDrugEntry } from "./fixtures/drug-entry";

const reviewer = { name: "Pharm. Test", pcnRegistrationNumber: null };

describe("canonicalJson / contentHash", () => {
  it("is independent of key order and whitespace", () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 3, c: 4 }] })).toBe('{"a":[2,{"c":4,"d":3}],"b":1}');
    expect(contentHash({ b: 1, a: 2 })).toBe(contentHash(JSON.parse('{ "a": 2,\n "b": 1 }')));
  });

  it("changes when any word changes", () => {
    const original = buildDrugContent();
    const edited = buildDrugContent({ keyWarnings: ["Test warnings."] });
    expect(contentHash(original)).not.toBe(contentHash(edited));
    expect(contentFingerprint(original)).toHaveLength(12);
  });

  it("matches the review CLI for every shipped catalog file", () => {
    const directory = path.join(process.cwd(), "data/drugs");
    for (const file of readdirSync(directory).filter((name) => name.endsWith(".json"))) {
      const raw = JSON.parse(readFileSync(path.join(directory, file), "utf8"));
      const cliHash = execFileSync("node", ["scripts/review-drugs.mjs", "hash", raw.id], { encoding: "utf8" }).trim();
      expect(cliHash).toBe(contentHash(raw.content));
    }
  });
});

describe("evaluateReview", () => {
  it("treats unreviewed entries as drafts", () => {
    expect(evaluateReview(buildDrugEntry()).state).toBe("draft");
  });

  it("approves only when the fingerprint matches the current content", () => {
    const hash = contentHash(buildDrugContent());
    const approved = buildDrugEntry({ status: "approved", reviewer, reviewedAt: "2026-11-29", contentHash: hash, notes: null });
    expect(evaluateReview(approved).state).toBe("approved");
    expect(evaluateReview(approved).reviewerName).toBe("Pharm. Test");
  });

  it("marks an approval stale as soon as the content is edited", () => {
    const hash = contentHash(buildDrugContent());
    const entry = buildDrugEntry({ status: "approved", reviewer, reviewedAt: "2026-11-29", contentHash: hash, notes: null });
    entry.content = { ...entry.content, usedFor: "Something else." };
    expect(evaluateReview(entry).state).toBe("stale");
  });

  it("uses the raw file content for the fingerprint", () => {
    const raw = { ...buildDrugContent(), usedFor: "Testing.  " };
    const entry = buildDrugEntry({
      status: "approved",
      reviewer,
      reviewedAt: "2026-11-29",
      contentHash: contentHash(raw),
      notes: null,
    });
    expect(evaluateReview(entry, raw).state).toBe("approved");
  });

  it("reports change requests", () => {
    const entry = buildDrugEntry({ status: "changes_requested", reviewer, reviewedAt: "2026-11-29", notes: "Fix dose." });
    expect(evaluateReview(entry).state).toBe("changes_requested");
  });
});
