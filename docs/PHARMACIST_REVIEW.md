# Pharmacist review process

MediVerify AI shows a medicine's dosing and safety information only after a licensed pharmacist has approved it. The code enforces this; it is not just a policy:

- Each entry in `data/drugs/` has a **content fingerprint**, a 12-character code worked out from its exact text.
- An approval records the fingerprint of the text the pharmacist read.
- If anyone changes even one word afterwards, the fingerprints no longer match. The approval stops counting and the entry disappears from the public app until it's reviewed again.
- Unreviewed entries are never shown in production. In local review mode they are shown with a "Draft, not reviewed" banner.

## For the team

1. **Draft or edit** an entry in `data/drugs/<id>.json`. Base dosing on the official label and list it under `sources`.
2. **Print a review sheet**: `npm run review:drugs -- sheet <id>`. This writes `review-sheets/<id>-<fingerprint>.md`. Print it or send it as a PDF.
3. **Optional:** preview the draft in the app by setting `DRUG_CATALOG_SHOW_UNREVIEWED=true` in `.env.local` and opening `/lookup`. This only works in development.
4. When the signed sheet comes back:
   - **Approved:**
     ```bash
     npm run review:drugs -- approve <id> --reviewer "Pharm. Full Name" --fingerprint <from sheet> [--pcn <number>] [--notes "..."] [--date YYYY-MM-DD]
     ```
     This is refused if the fingerprint on the sheet no longer matches the content, so you can never approve text the pharmacist didn't see.
   - **Changes requested:**
     ```bash
     npm run review:drugs -- request-changes <id> --reviewer "Pharm. Full Name" --notes "..."
     ```
     Make the changes, then start again from step 2.
5. **Keep the signed sheets** somewhere safe (not in the public repository). They are your audit trail.
6. Run `npm run review:drugs -- verify` before every deploy. Add it to CI. It fails if any approved entry was edited after approval.

`npm run review:drugs -- status` lists every entry with its state and fingerprint.

## For the pharmacist

You'll receive a sheet showing exactly what the public will read for one medicine. Please check:

- **Ingredients, strengths and forms** match what is registered and sold in Nigeria. The drafts are based on UK, US and international labels, so please correct anything that differs locally.
- **Adult dosing** matches the current approved label for the stated strength, including the maximum dose and duration.
- **Children:** the app never gives children's doses. It sends people to the label or a pharmacist. Please confirm the wording is safe.
- **Warnings and "get medical help if"** are complete and suitable for the public.
- **Packaging red flags** are accurate and won't wrongly alarm owners of genuine packs.
- **Language** is clear for someone without medical training.

Then tick Approve or Changes requested, add notes, then sign and date the sheet. Copy the fingerprint onto the sheet as shown.

Your name and review date are shown to users next to the information you approved ("Reviewed by Pharm. Name on date"). Your PCN registration number is published only if you provide it.

## Re-review

Review each entry again when the label changes, when NAFDAC issues an alert about the product, or at least once a year.
