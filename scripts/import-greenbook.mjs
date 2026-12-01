#!/usr/bin/env node
/**
 * Builds data/registry/greenbook-snapshot.json from an export of NAFDAC Greenbook records.
 *
 * Accepted input: a JSON array of records (or an object with an "items" or "records" array).
 * Two record shapes are understood:
 *   1. Greenbook export field names: registrationNumber, productName, activeIngredients,
 *      strength, dosageForm, manufacturer {name}, applicant {name}, status, approvedAt,
 *      expiresAt, detailUrl, fetchedAt
 *   2. Snapshot field names: nrn, productName, activeIngredients, ... (re-importing a snapshot)
 *
 * Usage:
 *   node scripts/import-greenbook.mjs --input ./greenbook-export.json [--captured-at 2026-10-02]
 *        [--output data/registry/greenbook-snapshot.json]
 *
 * Only obtain data in ways NAFDAC's terms allow. Re-run monthly so the snapshot stays current;
 * the app shows the snapshot date to users.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const DEFAULT_OUTPUT = "data/registry/greenbook-snapshot.json";

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key.startsWith("--")) throw new Error(`Unexpected argument "${key}".`);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`Missing value for ${key}.`);
    args[key.slice(2)] = value;
    index += 1;
  }
  return args;
}

function text(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "object" && "name" in value) return text(value.name);
  const trimmed = String(value).trim();
  return trimmed === "" ? null : trimmed;
}

function list(value) {
  if (Array.isArray(value)) return value.map(text).filter(Boolean);
  const single = text(value);
  return single ? single.split(/\s*[,;+/]\s*/).filter(Boolean) : [];
}

function isoDate(value) {
  const candidate = text(value);
  if (!candidate) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(candidate);
  return match ? match[1] : null;
}

function mapRecord(raw) {
  const nrn = text(raw.nrn ?? raw.registrationNumber ?? raw.registration_number ?? raw.NRN);
  const productName = text(raw.productName ?? raw.product_name ?? raw.name);
  if (!nrn || !productName) return null;
  return {
    nrn,
    productName,
    activeIngredients: list(raw.activeIngredients ?? raw.active_ingredients),
    strength: text(raw.strength),
    dosageForm: text(raw.dosageForm ?? raw.dosage_form),
    manufacturer: text(raw.manufacturer),
    applicant: text(raw.applicant),
    status: text(raw.status),
    approvedAt: isoDate(raw.approvedAt ?? raw.approved_at),
    expiresAt: isoDate(raw.expiresAt ?? raw.expires_at),
    detailUrl: text(raw.detailUrl ?? raw.detail_url),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input) throw new Error("--input is required.");

  const parsed = JSON.parse(await readFile(args.input, "utf8"));
  const rawRecords = Array.isArray(parsed) ? parsed : (parsed.items ?? parsed.records);
  if (!Array.isArray(rawRecords)) throw new Error("Input must be an array, or an object with an items/records array.");

  const records = [];
  let skipped = 0;
  let latestFetch = null;
  for (const raw of rawRecords) {
    const record = mapRecord(raw ?? {});
    if (!record) {
      skipped += 1;
      continue;
    }
    records.push(record);
    const fetched = isoDate(raw.fetchedAt);
    if (fetched && (!latestFetch || fetched > latestFetch)) latestFetch = fetched;
  }

  if (records.length === 0) throw new Error("No usable records found (each needs a registration number and product name).");

  const capturedAt = args["captured-at"] ?? parsed.capturedAt ?? latestFetch ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(capturedAt)) throw new Error("--captured-at must be YYYY-MM-DD.");

  const snapshot = {
    source: "NAFDAC Greenbook",
    sourceUrl: "https://greenbook.nafdac.gov.ng/",
    capturedAt,
    records,
  };

  const output = args.output ?? DEFAULT_OUTPUT;
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(snapshot));

  // Approximate count for the log only; the app applies the full normalisation rules at load.
  const uniqueNumbers = new Set(
    records.map((record) => record.nrn.toUpperCase().replace(/[\s‐-―−_.\-]+/g, "-")),
  ).size;
  console.log(
    `Wrote ${records.length} records (${uniqueNumbers} distinct numbers, ${skipped} skipped) captured ${capturedAt} to ${output}`,
  );
}

main().catch((error) => {
  console.error(`import-greenbook failed: ${error.message}`);
  process.exit(1);
});
