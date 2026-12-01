#!/usr/bin/env node
/**
 * Pharmacist review workflow for data/drugs/*.json.
 *
 *   status                         List every entry and its review state.
 *   sheet <id> [--out DIR]         Write a printable review sheet (Markdown) for a pharmacist.
 *   approve <id> --reviewer NAME --fingerprint FP [--pcn NUMBER] [--notes TEXT] [--date YYYY-MM-DD]
 *                                  Record an approval. FP must be the fingerprint printed on the
 *                                  sheet the pharmacist signed; if the content changed since,
 *                                  approval is refused.
 *   request-changes <id> --reviewer NAME --notes TEXT [--pcn NUMBER] [--date YYYY-MM-DD]
 *   hash <id>                      Print the full content hash (used by tests).
 *   verify                         Exit 1 if any approval is stale or any file is malformed (CI).
 *
 * The fingerprint algorithm must stay identical to src/lib/drugs/content-hash.ts.
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const CATALOG_DIR = process.env.DRUG_CATALOG_DIR ?? "data/drugs";
const SHEETS_DIR = "review-sheets";

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .filter((key) => value[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

const contentHash = (content) => createHash("sha256").update(canonicalJson(content), "utf8").digest("hex");
const fingerprint = (content) => contentHash(content).slice(0, 12);

function fail(message) {
  console.error(`review-drugs: ${message}`);
  process.exit(1);
}

function parseFlags(args) {
  const positional = [];
  const flags = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg.startsWith("--")) {
      const value = args[index + 1];
      if (value === undefined || value.startsWith("--")) fail(`Missing value for ${arg}.`);
      flags[arg.slice(2)] = value;
      index += 1;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function entryPath(id) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id ?? "")) fail(`Invalid id "${id}".`);
  return path.join(CATALOG_DIR, `${id}.json`);
}

async function readEntry(id) {
  const file = entryPath(id);
  let entry;
  try {
    entry = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    fail(`Cannot read ${file}: ${error.message}`);
  }
  if (!entry || typeof entry !== "object" || !entry.content || !entry.review) fail(`${file} is missing content or review.`);
  return { file, entry };
}

async function writeEntry(file, entry) {
  await writeFile(file, `${JSON.stringify(entry, null, 2)}\n`);
}

function reviewState(entry) {
  const review = entry.review;
  if (review.status === "approved") return review.contentHash === contentHash(entry.content) ? "approved" : "STALE";
  if (review.status === "changes_requested") return "changes_requested";
  if (review.status === "draft") return "draft";
  return "INVALID";
}

async function allEntries() {
  let names;
  try {
    names = (await readdir(CATALOG_DIR)).filter((name) => name.endsWith(".json")).sort();
  } catch (error) {
    fail(`Cannot read ${CATALOG_DIR}: ${error.message}`);
  }
  const entries = [];
  for (const name of names) {
    const file = path.join(CATALOG_DIR, name);
    try {
      entries.push({ file, name, entry: JSON.parse(await readFile(file, "utf8")) });
    } catch (error) {
      entries.push({ file, name, error: error.message });
    }
  }
  return entries;
}

function today(flags) {
  const date = flags.date ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail("--date must be YYYY-MM-DD.");
  return date;
}

function reviewer(flags) {
  if (!flags.reviewer?.trim()) fail("--reviewer is required (the pharmacist's full name).");
  return { name: flags.reviewer.trim(), pcnRegistrationNumber: flags.pcn?.trim() || null };
}

/* ------------------------------------------------------------------------------------------ */

async function commandStatus() {
  const rows = (await allEntries()).map(({ name, entry, error }) =>
    error || !entry?.content
      ? [name, "INVALID", "-", error ?? "missing content"]
      : [
          entry.id,
          reviewState(entry),
          fingerprint(entry.content),
          entry.review.reviewer ? `${entry.review.reviewer.name} on ${entry.review.reviewedAt}` : "",
        ],
  );
  const header = ["id", "state", "fingerprint", "reviewer"];
  const widths = header.map((title, column) => Math.max(title.length, ...rows.map((row) => String(row[column]).length)));
  const line = (row) => row.map((cell, column) => String(cell).padEnd(widths[column])).join("  ");
  console.log(line(header));
  console.log(widths.map((width) => "-".repeat(width)).join("  "));
  rows.forEach((row) => console.log(line(row)));
}

function bullets(items) {
  return items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : "- (none)";
}

function renderSheet(entry) {
  const c = entry.content;
  const dosing = c.adultDosing
    ? [
        `**Applies to:** ${c.adultDosing.appliesTo}`,
        "",
        "**Dose:**",
        bullets(c.adultDosing.doseInstructions),
        "",
        `**Maximum:** ${c.adultDosing.maximum ?? "(not stated)"}`,
        "",
        "**How to take:**",
        bullets(c.adultDosing.howToTake),
        "",
        `**Duration:** ${c.adultDosing.duration ?? "(not stated)"}`,
      ].join("\n")
    : "_No adult dosing is shown for this medicine._";

  return `# Pharmacist review sheet: ${c.displayName}

| | |
|---|---|
| Entry id | \`${entry.id}\` |
| **Content fingerprint** | **\`${fingerprint(c)}\`** |
| Current review state | ${reviewState(entry)} |
| Sheet generated | ${new Date().toISOString().slice(0, 10)} |

This sheet shows exactly what MediVerify AI users will read. Your approval applies only to
content with the fingerprint above; any later edit cancels the approval automatically.

## 1. Identity

- **Name shown:** ${c.displayName}
- **Also searched as:** ${c.aliases.join(", ") || "(none)"}
- **Generic name:** ${c.genericName}
- **Class:** ${c.drugClass}
- **Used for:** ${c.usedFor}
- **Brand owner:** ${c.brandOwner ?? "(generic, many manufacturers)"}
- **Manufacturer note:** ${c.manufacturerNote ?? "(none)"}

**Active ingredients:**
${bullets(c.activeIngredients.map((ingredient) => `${ingredient.name}: ${ingredient.strength}`))}

**Forms and strengths:**
${bullets(c.formsAndStrengths)}

## 2. Adult dosing

${dosing}

## 3. Children

${c.childrenNote}

## 4. Key warnings

${bullets(c.keyWarnings)}

## 5. Get medical help if

${bullets(c.seekHelpIf)}

## 6. Packaging red flags

${bullets(c.packagingRedFlags)}

## 7. Sources used for the draft

${bullets(c.sources.map((source) => `${source.title}: ${source.url}`))}

---

## Reviewer checklist

- [ ] Active ingredients, strengths and forms match products registered in Nigeria
- [ ] Adult dosing matches the current approved label for the stated strength
- [ ] Maximum dose and duration are correct and clearly worded
- [ ] Children's note is safe (no child doses are given in the app)
- [ ] Warnings and "get help" signs are complete and suitable for the public
- [ ] Packaging red flags are accurate and won't wrongly alarm owners of genuine packs
- [ ] Language is clear for a non-expert reader
- [ ] Sources are current, or I have noted better ones

**Decision:** [ ] Approve as written  [ ] Changes requested (describe below)

Notes / requested changes:

&nbsp;

&nbsp;

Pharmacist full name: ______________________________

PCN registration number (optional to publish): ______________________________

Signature: ______________________   Date: ______________

Approved fingerprint (copy from above): \`${fingerprint(c)}\`
`;
}

async function commandSheet(id, flags) {
  const { entry } = await readEntry(id);
  const directory = flags.out ?? SHEETS_DIR;
  await mkdir(directory, { recursive: true });
  const output = path.join(directory, `${id}-${fingerprint(entry.content)}.md`);
  await writeFile(output, renderSheet(entry));
  console.log(`Review sheet written to ${output} (fingerprint ${fingerprint(entry.content)}).`);
}

async function commandApprove(id, flags) {
  const { file, entry } = await readEntry(id);
  const current = fingerprint(entry.content);
  if (!flags.fingerprint) fail("--fingerprint is required: copy it from the signed review sheet.");
  if (flags.fingerprint.trim().toLowerCase() !== current) {
    fail(
      `Fingerprint mismatch: the sheet says ${flags.fingerprint}, the content is now ${current}. ` +
        "The content changed after the sheet was printed. Generate a new sheet and review again.",
    );
  }
  entry.review = {
    status: "approved",
    reviewer: reviewer(flags),
    reviewedAt: today(flags),
    contentHash: contentHash(entry.content),
    notes: flags.notes?.trim() || null,
  };
  await writeEntry(file, entry);
  console.log(`Approved ${id} (fingerprint ${current}) by ${entry.review.reviewer.name}.`);
}

async function commandRequestChanges(id, flags) {
  const { file, entry } = await readEntry(id);
  if (!flags.notes?.trim()) fail("--notes is required: describe the changes requested.");
  entry.review = {
    status: "changes_requested",
    reviewer: reviewer(flags),
    reviewedAt: today(flags),
    notes: flags.notes.trim(),
  };
  await writeEntry(file, entry);
  console.log(`Recorded change request for ${id}.`);
}

async function commandHash(id) {
  const { entry } = await readEntry(id);
  console.log(contentHash(entry.content));
}

async function commandVerify() {
  let failed = false;
  for (const { name, entry, error } of await allEntries()) {
    if (error || !entry?.content || !entry?.review) {
      console.error(`FAIL ${name}: ${error ?? "missing content or review"}`);
      failed = true;
      continue;
    }
    const state = reviewState(entry);
    if (state === "STALE") {
      console.error(`FAIL ${entry.id}: approved content was edited after approval. Re-review required.`);
      failed = true;
    } else if (state === "INVALID") {
      console.error(`FAIL ${entry.id}: unknown review status.`);
      failed = true;
    } else {
      console.log(`ok   ${entry.id}: ${state}`);
    }
  }
  if (failed) process.exit(1);
}

const [command, ...rest] = process.argv.slice(2);
const { positional, flags } = parseFlags(rest);

const commands = {
  status: () => commandStatus(),
  sheet: () => commandSheet(positional[0], flags),
  approve: () => commandApprove(positional[0], flags),
  "request-changes": () => commandRequestChanges(positional[0], flags),
  hash: () => commandHash(positional[0]),
  verify: () => commandVerify(),
};

if (!command || !commands[command]) {
  fail(`Unknown command "${command ?? ""}". Use one of: ${Object.keys(commands).join(", ")}.`);
}
commands[command]().catch((error) => fail(error.message));
