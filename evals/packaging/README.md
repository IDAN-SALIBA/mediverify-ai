# Packaging evaluation set

This folder measures how well MediVerify catches fakes and how often it wrongly flags genuine packs. Run it before every prompt or weight change, and keep the reports.

## 1. Collect photos

Aim for **at least 30 cases** to start: about half genuine and half counterfeit. Photograph the way users will: on a phone, in ordinary light. Include some imperfect photos too.

- **Genuine:** packs bought from licensed pharmacies, with the receipt kept. Cover the medicines your users ask about most (antimalarials, antibiotics, painkillers).
- **Counterfeit:**
  - **Real seized or reported fakes:** for example, packs handed in to a pharmacist, or the photos in NAFDAC public alerts. Use alert images for internal testing only.
  - **Staged fakes:** genuine packs altered deliberately, such as a misspelling written with a marker, a covered or re-printed batch number, or a cut and re-taped seal. Say "staged" in `source`.
- For each case, photograph **one side per photo** (box front, the batch/expiry side, the blister back), up to 4 photos.

Put the photos in `images/`. This folder is git-ignored: real packs and alert images must not be published.

## 2. Label them

Copy `labels.example.json` to `labels.json` and add one entry per pack:

- `label`: `genuine` or `counterfeit`. Only label as counterfeit what you can justify, and record why in `source`.
- `view`: optional; one of `box_front`, `box_back`, `box_side`, `blister_front`, `blister_back`, `bottle_label`, `sachet`, `seal` or `leaflet`.
- `expected`: optional. The NAFDAC number, batch number and expiry date **exactly as printed**, used to measure how accurately the model reads text.

## 3. Run

```bash
npm run evals
```

This needs `ANTHROPIC_API_KEY` in `.env.local`. Each photo is one paid API call. Reports are written to `evals/reports/`: a Markdown summary plus JSON with every analysis.

## 4. Read the report

- **Counterfeits caught (sensitivity):** how many fakes were flagged as Suspicious or High Risk.
- **Genuine packs not flagged (specificity):** how many real packs came out clean.
- **Genuine packs called High Risk:** the most harmful error, because it tells someone their real medicine is fake. Keep it as close to 0 as possible.
- **Transcription accuracy:** how often the NAFDAC number, batch number and expiry date were read exactly.
- **Threshold sweep:** how catch rate and false alarms would change at different Suspicious thresholds. Use it, together with a pharmacist, to tune `src/lib/scoring/weights.ts`.

Look closely at every **missed counterfeit** and every **flagged genuine pack** listed in the report. Usually the fix belongs in the prompt (bump its version) or a weight, not in the code.

## Photo quality pre-check

The on-device blur, glare and darkness thresholds (`src/lib/image/quality-check.ts`) run in the browser, so they're tuned separately. While testing on phones, note the `metrics` values for good and bad photos and adjust the defaults.
