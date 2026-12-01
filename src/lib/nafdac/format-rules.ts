/**
 * NAFDAC Registration Number (NRN) format rules.
 *
 * IMPORTANT: NAFDAC does not publish an official key to its number series. The series
 * meanings below are patterns observed in NAFDAC's own published register (the Greenbook),
 * not rules NAFDAC has stated. So:
 *  - a well-formed number proves nothing about authenticity (counterfeiters copy real
 *    numbers; see NAFDAC Public Alert 023/2026, where fakes carried another product's NRN);
 *  - an unusual-looking number is a reason to verify further, never proof of a fake.
 * The registry cross-check (registry.ts) is the strong signal; this module only reads and
 * normalises what the user typed or what the vision model transcribed.
 *
 * Observed shape: a series code (letter + 1-2 digits, or two bare digits), a hyphen, then
 * 4 digits (older numbers) or 6 digits starting with "10" (newer numbers), optionally
 * followed by "L" for a listed (not registered) product, e.g. A4-5180, A11-100249, A7-100870L.
 *
 * Pure and dependency-free: used by the API and for live hints in the browser.
 */

export type SeriesFamily =
  | "medicine"
  | "medical_device"
  | "vaccine_biologic"
  | "veterinary"
  | "herbal_or_listed"
  | "non_drug"
  | "unknown";

/** Series codes observed in NAFDAC's registers, mapped to the product family they are used for. */
export const OBSERVED_SERIES: Readonly<Record<string, Exclude<SeriesFamily, "unknown">>> = {
  A4: "medicine",
  B4: "medicine",
  C4: "medicine",
  A11: "medicine",
  "04": "medicine",
  A3: "medical_device",
  "03": "medical_device",
  A6: "vaccine_biologic",
  A9: "veterinary",
  A10: "veterinary",
  A7: "herbal_or_listed",
  "01": "non_drug",
  "02": "non_drug",
  "05": "non_drug",
  "06": "non_drug",
  "07": "non_drug",
  "08": "non_drug",
  "10": "non_drug",
};

/** Longest first, so "A11" is tried before a hypothetical "A1" when no hyphen was typed. */
const SERIES_BY_LENGTH = Object.keys(OBSERVED_SERIES).sort((a, b) => b.length - a.length);

export type NrnFormatVerdict = "valid" | "unusual" | "invalid";

export type NrnLooksLike = "nrn" | "barcode" | "date" | "empty" | "unknown";

export type FormatFindingCode =
  | "empty"
  | "barcode_entered"
  | "date_entered"
  | "unrecognised_shape"
  | "label_text_removed"
  | "separator_added"
  | "characters_corrected"
  | "unknown_series"
  | "unusual_digit_count"
  | "unusual_six_digit_start"
  | "listing_suffix"
  | "non_medicine_series"
  | "device_series"
  | "vaccine_series"
  | "veterinary_series"
  | "herbal_series";

export type FindingSeverity = "info" | "caution" | "warning";

export interface FormatFinding {
  code: FormatFindingCode;
  severity: FindingSeverity;
  message: string;
}

export interface NrnFormatResult {
  input: string;
  /** Canonical form such as "A4-1234" or "A7-100870L"; null when the input could not be read. */
  normalized: string | null;
  verdict: NrnFormatVerdict;
  looksLike: NrnLooksLike;
  series: string | null;
  family: SeriesFamily | null;
  digits: string | null;
  isListing: boolean;
  findings: FormatFinding[];
}

const MAX_INPUT_LENGTH = 60;

const LABEL_PREFIX =
  /^\s*(?:NAFDAC\s*)?(?:REG(?:ISTRATION)?\s*\.?\s*)?(?:NO\s*\.?|NUMBER|NRN)?\s*[:#]?\s*/;

/** Any dash-like character, slash, dot, underscore or whitespace between parts. */
const SEPARATORS = /[\s‐-―−_.\-]+/g;

function finding(code: FormatFindingCode, severity: FindingSeverity, message: string): FormatFinding {
  return { code, severity, message };
}

function emptyResult(input: string, looksLike: NrnLooksLike, findings: FormatFinding[]): NrnFormatResult {
  return {
    input,
    normalized: null,
    verdict: "invalid",
    looksLike,
    series: null,
    family: null,
    digits: null,
    isListing: false,
    findings,
  };
}

/** Converts letters commonly confused with digits. Returns null if anything else remains. */
function toDigits(value: string): { digits: string; corrected: boolean } | null {
  const converted = value.replace(/O/g, "0").replace(/[IL]/g, "1");
  if (!/^\d+$/.test(converted)) return null;
  return { digits: converted, corrected: converted !== value };
}

/** Normalises a series code: "O4" -> "04", "AII" -> "A11". */
function normaliseSeries(value: string): { series: string; corrected: boolean } | null {
  // Two characters that could all be digits ("O4", "04") are a bare-digit series: try that
  // reading first, otherwise "O4" would be taken as letter O + 4.
  if (/^[0-9OIL]{2}$/.test(value)) {
    const bare = toDigits(value);
    if (bare) return { series: bare.digits, corrected: bare.corrected };
  }
  const match = /^([A-Z]?)([0-9OIL]{1,2})$/.exec(value);
  if (!match) return null;
  const letter = match[1] ?? "";
  const numeric = toDigits(match[2] ?? "");
  if (!numeric) return null;
  // A bare-digit series is always two digits ("04"), a lettered series is 1-2 digits.
  if (letter === "" && numeric.digits.length !== 2) return null;
  return { series: `${letter}${numeric.digits}`, corrected: numeric.corrected };
}

interface SplitResult {
  seriesPart: string;
  numberPart: string;
  separatorAdded: boolean;
}

function splitParts(compact: string): SplitResult | null {
  const hyphenated = compact.split("-").filter(Boolean);
  if (hyphenated.length >= 2) {
    return {
      seriesPart: hyphenated[0] ?? "",
      numberPart: hyphenated.slice(1).join(""),
      separatorAdded: false,
    };
  }

  // No separator typed ("A41234"): try observed series codes, longest first.
  const joined = hyphenated[0] ?? "";
  for (const series of SERIES_BY_LENGTH) {
    const withOcr = joined.slice(0, series.length).replace(/O/g, "0").replace(/I/g, "1");
    if (withOcr === series && joined.length > series.length) {
      return { seriesPart: joined.slice(0, series.length), numberPart: joined.slice(series.length), separatorAdded: true };
    }
  }
  return null;
}

const FAMILY_FINDINGS: Partial<Record<SeriesFamily, FormatFinding>> = {
  non_drug: finding(
    "non_medicine_series",
    "warning",
    "Numbers in this series are used for food, water, cosmetics or chemicals, not medicines. A medicine carrying it should be checked carefully with a pharmacist.",
  ),
  medical_device: finding(
    "device_series",
    "info",
    "Numbers in this series are used for medical devices and test kits. That is expected for a device, but not for tablets, syrups or injections.",
  ),
  vaccine_biologic: finding(
    "vaccine_series",
    "info",
    "Numbers in this series are mostly used for vaccines and biological products, plus some veterinary products.",
  ),
  veterinary: finding(
    "veterinary_series",
    "caution",
    "Numbers in this series are used for veterinary (animal) products. Do not use an animal medicine for people.",
  ),
  herbal_or_listed: finding(
    "herbal_series",
    "info",
    "Numbers in this series are mostly used for herbal products and supplements.",
  ),
};

export function validateNrnFormat(rawInput: string): NrnFormatResult {
  const input = rawInput.slice(0, MAX_INPUT_LENGTH);
  const upper = input.normalize("NFKC").toUpperCase().trim();

  if (upper === "") {
    return emptyResult(input, "empty", [finding("empty", "info", "Enter the number printed after \"NAFDAC Reg. No.\" on the pack.")]);
  }

  const findings: FormatFinding[] = [];

  const withoutLabel = upper.replace(LABEL_PREFIX, "");
  if (withoutLabel.length !== upper.length && withoutLabel.length > 0) {
    findings.push(finding("label_text_removed", "info", "We removed the label text and kept only the number."));
  }

  // Dates use slashes, NRNs use hyphens. Check before slashes are treated as separators.
  if (/^\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{2,4}$/.test(withoutLabel) || /^\d{1,2}\s*\/\s*\d{4}$/.test(withoutLabel)) {
    return emptyResult(input, "date", [
      finding("date_entered", "info", "This looks like a date (such as the expiry date), not a NAFDAC number."),
    ]);
  }

  const compact = withoutLabel.replace(/\//g, "-").replace(SEPARATORS, "-").replace(/^-+|-+$/g, "");
  const digitsOnly = compact.replace(/-/g, "");

  if (/^\d{12,14}$/.test(digitsOnly)) {
    return emptyResult(input, "barcode", [
      finding(
        "barcode_entered",
        "info",
        "This looks like the barcode (the long number under the black stripes). The NAFDAC number is shorter, like A4-1234, and is printed near \"NAFDAC Reg. No.\".",
      ),
    ]);
  }

  const parts = splitParts(compact);
  const unrecognised = finding(
    "unrecognised_shape",
    "caution",
    "This doesn't match the usual NAFDAC number shape: a short code, a hyphen, then 4 or 6 digits (for example A4-1234 or A11-100249).",
  );
  if (!parts) return emptyResult(input, "unknown", [...findings, unrecognised]);

  const series = normaliseSeries(parts.seriesPart);

  let numberPart = parts.numberPart;
  const isListing = /L$/.test(numberPart) && numberPart.length > 1;
  if (isListing) numberPart = numberPart.slice(0, -1);
  const digits = toDigits(numberPart);

  if (!series || !digits || digits.digits.length < 4 || digits.digits.length > 6) {
    return emptyResult(input, "unknown", [...findings, unrecognised]);
  }

  if (parts.separatorAdded) {
    findings.push(finding("separator_added", "info", "We added the hyphen between the series and the number."));
  }
  if (series.corrected || digits.corrected) {
    findings.push(
      finding("characters_corrected", "info", "We read letters like O and I as the digits 0 and 1. Please check this matches the pack."),
    );
  }

  let verdict: NrnFormatVerdict = "valid";
  const knownFamily = OBSERVED_SERIES[series.series];
  const family: SeriesFamily = knownFamily ?? "unknown";

  if (!knownFamily) {
    verdict = "unusual";
    findings.push(
      finding("unknown_series", "caution", `We have not seen the series "${series.series}" in NAFDAC's published registers.`),
    );
  } else {
    const familyFinding = FAMILY_FINDINGS[knownFamily];
    if (familyFinding) findings.push(familyFinding);
  }

  if (digits.digits.length === 5) {
    verdict = "unusual";
    findings.push(
      finding("unusual_digit_count", "caution", "NAFDAC numbers usually have 4 or 6 digits after the hyphen. This one has 5."),
    );
  } else if (digits.digits.length === 6 && !digits.digits.startsWith("10")) {
    verdict = "unusual";
    findings.push(
      finding("unusual_six_digit_start", "caution", "Six-digit NAFDAC numbers usually start with 10. This one doesn't."),
    );
  }

  if (isListing) {
    findings.push(
      finding(
        "listing_suffix",
        "caution",
        "The L at the end means this product is LISTED with NAFDAC, not registered as a medicine. Listed products (mostly herbal remedies and supplements) have a lighter safety review and must not claim to treat diseases.",
      ),
    );
  }

  return {
    input,
    normalized: `${series.series}-${digits.digits}${isListing ? "L" : ""}`,
    verdict,
    looksLike: "nrn",
    series: series.series,
    family,
    digits: digits.digits,
    isListing,
    findings,
  };
}

/** Convenience for indexing registry records: canonical form or null. */
export function normalizeNrn(value: string): string | null {
  return validateNrnFormat(value).normalized;
}
