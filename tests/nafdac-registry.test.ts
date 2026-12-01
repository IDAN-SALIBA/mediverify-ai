import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSnapshotRegistry,
  getRegistry,
  loadSnapshotFile,
  resetRegistryCache,
} from "@/lib/nafdac/registry";
import { testSnapshot } from "./fixtures/registry-snapshot";

describe("createSnapshotRegistry", () => {
  const registry = createSnapshotRegistry(testSnapshot);

  it("finds records by normalised number", () => {
    const result = registry.lookup("A4-1001");
    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.records).toHaveLength(1);
      expect(result.records[0]?.status).toBe("active");
      expect(result.capturedAt).toBe("2026-10-02");
    }
  });

  it("normalises numbers stored in the snapshot", () => {
    const result = registry.lookup("B4-3003");
    expect(result.available && result.records[0]?.status).toBe("inactive");
  });

  it("returns an empty list for unknown numbers", () => {
    const result = registry.lookup("A4-9999");
    expect(result.available && result.records).toEqual([]);
  });
});

describe("snapshot loading", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "mv-registry-"));
    resetRegistryCache();
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(async () => {
    resetRegistryCache();
    await rm(directory, { recursive: true, force: true });
  });

  it("returns null for a missing file", async () => {
    expect(await loadSnapshotFile(path.join(directory, "missing.json"))).toBeNull();
  });

  it("loads a valid snapshot file", async () => {
    const file = path.join(directory, "snapshot.json");
    await writeFile(file, JSON.stringify(testSnapshot));
    const registry = await getRegistry(file);
    expect(registry.available).toBe(true);
  });

  it("reports unavailable (without throwing) when the file is missing", async () => {
    const registry = await getRegistry(path.join(directory, "missing.json"));
    expect(registry.available).toBe(false);
    expect(registry.lookup("A4-1001")).toEqual({ available: false });
  });

  it("reports unavailable (without throwing) when the file is invalid", async () => {
    const file = path.join(directory, "broken.json");
    await writeFile(file, JSON.stringify({ records: "nope" }));
    expect((await getRegistry(file)).available).toBe(false);
  });
});
