# MediVerify AI

Helps consumers, students and pharmacists in Nigeria spot warning signs of counterfeit medicines from packaging photos and NAFDAC details.

**Version 1.0: all six phases complete.** Before launch, see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).
- **Packaging analyzer** (Phase 2): phone photo → on-device compression and quality pre-check → Vision LLM with strict structured output → plain-language findings.
- **NAFDAC number check** (Phase 3): format rules, a lookup in a local copy of the NAFDAC Greenbook, and a check that the number belongs to *this* product.
- **Trust Score and guided check** (Phase 5): one flow at `/check` (medicine name → up to 4 photos → NAFDAC number) with a live verdict: **No red flags found**, **Suspicious**, **High risk** or **Not enough to decide**. Each verdict comes with a confidence level, a point-by-point breakdown and safety steps.
- **Production readiness** (Phase 6):
  - an installable app that opens on a weak signal, with an offline page that never caches checks or photos;
  - an accuracy evaluation harness;
  - a strict Content Security Policy, HSTS, a health endpoint and startup checks;
  - CI and a deployment checklist.
- **Drug info lookup** (Phase 4): pharmacist-reviewed entries with dosing, enforced by content fingerprints. Any other medicine gets AI-generated general information that never includes dosing.

## Requirements

- Node.js 20.9 or newer
- An Anthropic API key (for packaging scans and the AI drug-info fallback; the NAFDAC check and reviewed drug entries work without one)
- Optional: an Upstash Redis database for production rate limiting
- Optional but strongly recommended: a Greenbook snapshot (see below)

## Setup

```bash
npm install
cp .env.example .env.local      # add ANTHROPIC_API_KEY
npm run typecheck
npm test
npm run dev                     # http://localhost:3000
```

To load the register snapshot:

```bash
npm run import:greenbook -- --input ./path/to/greenbook-export.json
```

See `data/registry/README.md`. Without a snapshot, the NAFDAC check falls back to format rules plus a link to the official Greenbook, and says so.

## Key documents

| Document | For |
|---|---|
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Launch checklist, environment variables, monitoring, security notes |
| [`docs/PHARMACIST_REVIEW.md`](docs/PHARMACIST_REVIEW.md) | How drug entries get pharmacist approval |
| [`evals/packaging/README.md`](evals/packaging/README.md) | Building the labelled photo set and measuring accuracy |
| [`data/registry/README.md`](data/registry/README.md) | Loading the NAFDAC Greenbook copy |

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Develop, build and serve |
| `npm run verify` | Type-check, unit tests and the pharmacist-approval check (what CI runs, plus build) |
| `npm run evals` | Run the labelled photo set through the real pipeline (paid API calls) |
| `npm run review:drugs -- <command>` | Pharmacist review workflow (`status`, `sheet`, `approve`, `request-changes`, `verify`) |
| `npm run import:greenbook -- --input <file>` | Build the NAFDAC register copy |

## How the NAFDAC check works

1. **Format rules** (`src/lib/nafdac/format-rules.ts`) clean up what the user typed. They remove "NAFDAC Reg. No." label text, accept any dash or space, add a missing hyphen, and fix O→0 and I→1 mix-ups. They also spot barcodes and dates typed by mistake. The number is then classified by its series.
   - NAFDAC does not publish what each series means. The series table is based on how series are used in NAFDAC's published register, and the app says so.
   - A correct-looking number never counts as proof, and an unusual one never counts as a fake.
2. **Registry lookup** (`src/lib/nafdac/registry.ts`) checks the number against a local index built from the Greenbook snapshot.
   - The Greenbook has no documented public API, so the app does not query it live. The local index is instant, costs users no extra data, and keeps working when the government site is down.
   - The same number can appear on several products, so a lookup returns a list.
3. **Name match** (`src/lib/nafdac/name-match.ts`) compares the product name with each registered product. It tolerates small typos and gives one of four results: match, ingredient only, no match, or no name given.
   - This catches the most common trick: a real number copied from a *different* product. In NAFDAC Public Alert 023/2026, for example, fake proguanil tablets carried 04-6433, which is registered to Feroglobin B12.
4. **Assessment** (`src/lib/nafdac/assess.ts`) gives a deterministic signal: `consistent`, `inconclusive`, `caution`, `warning` or `needs_input`. It comes with plain-language reasons and next steps. The Phase 5 Trust Score will use this signal.

Format hints run in the browser as the user types, so there's instant feedback with no network use. Packaging results include a "Check this NAFDAC number" button, pre-filled with the number and product name read from the photo.

## How the Trust Score works

The verdict is worked out by plain rules in code (`src/lib/scoring/trust-score.ts`), never by the AI. The same evidence always gives the same verdict, and every risk point is tied to a finding the user can read. The weights are in one file (`src/lib/scoring/weights.ts`) so they're easy to audit and adjust.

1. **Packaging findings:** each warning sign is worth points by severity (critical 60, high 30, medium 15, low 3), adjusted for:
   - the model's confidence: ×1, ×0.7 or ×0.4;
   - whether it was **seen directly** on the pack (×1) or is a **memory-based comparison** (×0.5).
2. **Findings that mean High Risk on their own:**
   - a critical problem seen directly on the pack, such as a misspelt product name or a broken seal;
   - batch numbers that clearly differ between the box and the blister;
   - a NAFDAC number registered to a **different product**.
3. **Date checks**, done in code rather than by the AI: the expiry date is read in every common pack format. The engine also catches a manufacturing date in the future, an expiry date before the manufacturing date, and different expiry dates on different parts of the pack.
   - An **expired** pack gets a separate "Do not use" alert. It doesn't change the authenticity verdict, because expired genuine medicine isn't counterfeit, but it's still unsafe.
4. **Consistency checks:** the batch number and product name should be the same on every photo, and the NAFDAC number checked should match the one printed on the pack. A batch number that differs by one character counts as a possible misread, not as decisive.
5. **Thresholds:** 15 or more points is **Suspicious**, 60 or more is **High Risk**. **No red flags** needs at least one usable photo. With no usable evidence the result is **Not enough to decide**, never reassurance.
6. **Confidence:** High needs two usable photos, a visible batch number or expiry date, *and* a NAFDAC number registered to a matching product. The result also lists what would make it more reliable.

The engine runs in the browser, so the verdict updates instantly as each photo or the NAFDAC check comes in, with no extra network use. The NAFDAC number is filled in automatically from the first photo that shows it.

## How the drug lookup works

1. **Reviewed catalog** (`data/drugs/*.json`): one file per medicine, with ingredients, forms, usual adult dose, children's note, warnings, "get help" signs, packaging red flags and sources.
   - Each entry carries a pharmacist review record tied to a **content fingerprint** (`src/lib/drugs/content-hash.ts`).
   - Only entries whose approval matches their current content are shown to the public. Editing a single word makes the approval stale, and the entry is hidden until it's reviewed again.
2. **Review workflow:** run `npm run review:drugs -- <status | sheet | approve | request-changes | verify>`. The full process is in [`docs/PHARMACIST_REVIEW.md`](docs/PHARMACIST_REVIEW.md).
   - Approving requires the fingerprint printed on the signed sheet, so nobody can approve text the pharmacist didn't see.
   - Add `verify` to CI.
3. **AI fallback** (`src/lib/ai/drug-general-info.ts`), for medicines not in the reviewed catalog:
   - The schema has **no field for dosing**, the prompt forbids it, and a dosing guard (`src/lib/ai/dosing-guard.ts`) removes any sentence that reads like a dose instruction.
   - Answers are clearly labelled as AI-generated and unreviewed.
   - Answers are cached for 24 h, and the AI has its own rate limit.
4. **Search** (`src/lib/drugs/search.ts`) reuses the NAFDAC name matcher, so typos still match ("augmentine" finds Augmentin). An ingredient-only match ("amoxicillin" → Augmentin) is shown as *related*, not as the answer, because those are different medicines.

The three seed entries (Coartem, Augmentin, Paracetamol) are **drafts** based on official labels. They stay hidden from the public until a pharmacist approves them. To preview them locally, set `DRUG_CATALOG_SHOW_UNREVIEWED=true`. This is ignored in production.

## Tests

`npm test` runs these suites:

| Suite | Covers |
|---|---|
| `packaging-schema`, `normalize-packaging-analysis`, `packaging-prompt` | Vision output contract, safe clean-up, prompt-injection hardening |
| `quality-check`, `validate-upload` | On-device photo checks, image format detection from bytes |
| `anthropic-provider`, `analyze-packaging`, `analyze-packaging-route` | Vision API adapter, retries, the packaging route |
| `rate-limit` | Window limits and combined limiters |
| `nafdac-format-rules` | Normalisation, OCR fixes, series, listings (L suffix), barcode/date detection |
| `nafdac-name-match` | Brand vs ingredient matching, typo tolerance, copied-number pattern |
| `nafdac-registry` | Snapshot index, missing/invalid snapshot handled without errors |
| `nafdac-assess` | Every signal branch, including "not found never means fake" |
| `validate-nafdac-route` | The NAFDAC route: validation, rate limiting, full responses |
| `drug-review` | Fingerprints, app/CLI hash agreement on every shipped file, all review states |
| `drug-catalog` | Shipped data is valid, nothing stale; drafts hidden from the public; malformed files skipped |
| `drug-search` | Exact/alias/typo matching; ingredient-only matches treated as related |
| `dosing-guard` | Dose-instruction detection and removal, product strengths kept |
| `drug-general-info` | Text-only AI request, retry, dosing stripped, no dosing fields in the schema |
| `drug-lookup` | Catalog first, AI fallback, caching, AI quota, unrecognised names |
| `drug-info-route` | Seed drafts never served publicly; validation; rate limiting |
| `pack-dates` | Every common pack date format, month-end expiry, impossible dates |
| `eval-metrics` | Catch rate, specificity, harmful false alarms, transcription matching, threshold sweep |
| `trust-score` | Every verdict path, decisive findings, memory-based limits, expiry alerts, cross-photo consistency, typed vs printed NAFDAC number |

## Manual test plan

### Phase 2: packaging

Run on a real Android phone over mobile data:

1. A clear photo of the batch/expiry side gives exact transcriptions.
2. Dark or blurry photos are caught before upload, and "Check anyway" leads to the retake panel, not invented findings.
3. A non-medicine photo returns "doesn't look like medicine packaging".
4. A misspelling you've added with a marker appears as a directly observed warning at the right location.
5. Seven scans within a minute: the seventh is politely refused.
6. In airplane mode, you see a clear connection message.
7. A renamed non-image file is rejected.
8. The logs show token counts per scan.

### Phase 3: NAFDAC number

1. Typing `a4 5180`, `NAFDAC Reg. No.: A4-5180` or `A45180` shows the live hint "We'll check this as A4-5180".
2. Typing a 13-digit barcode or `02/2027` explains that it's the barcode or a date, not the NAFDAC number.
3. With a snapshot loaded, a real number and its correct product name gives **Number checks out**, with the caveat that real numbers can be copied.
4. The same number with a different product's name gives **This number belongs to a different product**, with the NAFDAC complaints line.
5. A number missing from the snapshot gives **Not found in our copy**. It must never say the product is fake.
6. `A7-100870L` explains the product is *listed*, not registered. `01-1234` warns that it's a food or cosmetic series.
7. Deleting the snapshot and restarting: checks still work (format only) and say the register couldn't be searched.
8. From a packaging result, "Check this NAFDAC number" opens the check pre-filled.

### Phase 4: drug info

1. With default settings, searching "Coartem" shows the **AI-generated** view (orange banner, "How much to take: follow the pack"), because the seed entries are unreviewed drafts.
2. With `DRUG_CATALOG_SHOW_UNREVIEWED=true` in development, the same search shows the catalog entry under a red **DRAFT** banner.
3. Run `npm run review:drugs -- sheet coartem` and check that the sheet shows everything users will read, with its fingerprint.
4. On a copy of the data (`DRUG_CATALOG_DIR=/tmp/drugs`), approve with the right fingerprint. Check that the entry then shows "Reviewed by a pharmacist" with the name and date. Edit one word: the entry disappears from the public view and `verify` fails.
5. Ask the AI about several medicines (for example ibuprofen, metformin, amlodipine). No answer may contain a dose, frequency or duration. Report any that slip through so the guard can be tightened.
6. Search "augmentine" (typo) and "amoxicillin" (ingredient only). Check what's matched and what's listed as related.
7. Search "xyzabc": you get "couldn't recognise that medicine", with suggestions where there are any.
8. From a result, the "Check its NAFDAC number" button opens the NAFDAC check pre-filled with the product name.

### Phase 5: guided check and verdict

1. Add one clear photo of a genuine pack's batch/expiry side. The verdict shows **No red flags found** with **Low confidence**, and suggests checking the NAFDAC number and adding another side.
2. The NAFDAC field fills in automatically from the photo. Check it, and confidence rises.
3. Add a blister photo with the same batch number: you see "Same batch number on every photo" under Good signs. With a matching registration, confidence becomes **High**.
4. Write a misspelling on a pack with a marker and photograph it: the result is **High risk**, and the misspelling appears first under "What we found".
5. Photograph a box and a blister from **different** batches: the result is **High risk** for mismatched batch numbers.
6. Type a NAFDAC number that differs from the one on the pack: you get a typed-vs-printed warning.
7. Photograph an expired pack: a red "Do not use" alert appears above the verdict.
8. Add only a blurry photo: the result is **Not enough to decide**, never "No red flags".
9. Remove and retake photos, and check that the verdict updates each time.
10. Over slow mobile data, check that two photos can be checked at the same time and the page stays responsive.

### Phase 6: production readiness

1. Run `npm run build && npm start`. Open the site on a phone and choose "Add to Home screen": the shield icon appears and the app opens full-screen.
2. Load the site once, turn on airplane mode, and reopen it. You see the offline banner, the pages you visited are available, and other pages show the offline page with a self-check list. Checks fail with a clear message instead of hanging.
3. In the browser's developer tools, check the Network tab: `/api/*` requests are never served from the service worker.
4. Check the response headers: `Content-Security-Policy` and `Strict-Transport-Security` (production) are present. Reload a few pages and confirm the browser console shows no CSP errors.
5. `/api/health` returns only a status. With the `HEALTH_CHECK_TOKEN` header it returns the full readiness report, whose warnings should match your setup.
6. The server start-up logs contain one `startup.readiness` line listing what's configured.
7. Put 2 or 3 labelled cases in `evals/packaging/` and run `npm run evals`. A report appears in `evals/reports/`.
