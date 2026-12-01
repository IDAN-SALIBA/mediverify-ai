/**
 * Parses manufacturing and expiry dates as printed on Nigerian medicine packs, and decides
 * whether a pack has expired. The vision model transcribes dates exactly as printed; date
 * logic lives here, in code, because models are unreliable at date arithmetic.
 *
 * Supported shapes (with or without "EXP", "MFD", "MFG DATE", "USE BY" and similar labels):
 *   02/2027  02-2027  02.2027  02 2027  02/27
 *   31/12/2026  31-12-26          (day first, as used in Nigeria)
 *   2027-02  2027/02  2027-02-28
 *   FEB 2027  FEB-27  FEBRUARY 2027  28 FEB 2027  FEB 28 2027
 *
 * Pure and dependency-free.
 */

export interface PackDate {
  year: number;
  month: number;
  /** Null when only month and year are printed. */
  day: number | null;
}

const MONTHS: Record<string, number> = {
  JAN: 1, JANUARY: 1, FEB: 2, FEBRUARY: 2, MAR: 3, MARCH: 3, APR: 4, APRIL: 4, MAY: 5, JUN: 6, JUNE: 6,
  JUL: 7, JULY: 7, AUG: 8, AUGUST: 8, SEP: 9, SEPT: 9, SEPTEMBER: 9, OCT: 10, OCTOBER: 10, NOV: 11,
  NOVEMBER: 11, DEC: 12, DECEMBER: 12,
};

// Longer words first, so "EXP" does not match the start of "EXPIRES" and leave "IRES" behind.
const LABEL =
  /^(?:EXPIRATION|EXPIRES|EXPIRY|EXP|USE\s*BY|BEST\s*BEFORE|MANUFACTURED|MANUFACTURING|MFD|MFG|DOM)\.?\s*(?:DATE|DT)?\.?\s*(?:ON)?\s*[:.\-]?\s*/;

function expandYear(value: string): number | null {
  const year = Number(value);
  if (!Number.isInteger(year)) return null;
  if (value.length === 2) return 2000 + year;
  if (value.length === 4 && year >= 1990 && year <= 2099) return year;
  return null;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function build(year: number | null, month: number, day: number | null): PackDate | null {
  if (year === null || month < 1 || month > 12) return null;
  if (day !== null && (day < 1 || day > daysInMonth(year, month))) return null;
  return { year, month, day };
}

export function parsePackDate(raw: string | null | undefined): PackDate | null {
  if (!raw) return null;
  const text = raw.toUpperCase().trim().replace(LABEL, "").replace(/\s+/g, " ").trim();
  if (text === "") return null;

  let match: RegExpExecArray | null;

  // 2027-02-28 / 2027-02 / 2027/02
  if ((match = /^(\d{4})[\s/.\-](\d{1,2})(?:[\s/.\-](\d{1,2}))?$/.exec(text))) {
    return build(expandYear(match[1] ?? ""), Number(match[2]), match[3] ? Number(match[3]) : null);
  }
  // 31/12/2026 / 31-12-26 (day first)
  if ((match = /^(\d{1,2})[\s/.\-](\d{1,2})[\s/.\-](\d{2}|\d{4})$/.exec(text))) {
    return build(expandYear(match[3] ?? ""), Number(match[2]), Number(match[1]));
  }
  // 02/2027 / 02-27 / 02 2027
  if ((match = /^(\d{1,2})[\s/.\-](\d{2}|\d{4})$/.exec(text))) {
    return build(expandYear(match[2] ?? ""), Number(match[1]), null);
  }
  // 28 FEB 2027 / FEB 2027 / FEB-27 / FEB 28 2027 / FEB 28, 2027
  // A day after the month must be followed by a comma or space ("FEB 28 2027"), so that
  // "FEB 2027" is never read as 20 February.
  if ((match = /^(?:(\d{1,2})[\s/.\-]?)?([A-Z]{3,9})\.?(?:[\s/.\-]?(\d{1,2})(?:,\s?|\s))?[\s/.\-]?(\d{4}|\d{2})$/.exec(text))) {
    const month = MONTHS[match[2] ?? ""];
    if (!month) return null;
    const dayText = match[1] ?? match[3];
    return build(expandYear(match[4] ?? ""), month, dayText ? Number(dayText) : null);
  }
  return null;
}

/** Comparable number: YYYYMMDD. Month-only dates use the LAST day of the month for expiry. */
function toOrdinal(date: PackDate, monthOnly: "start" | "end"): number {
  const day = date.day ?? (monthOnly === "end" ? daysInMonth(date.year, date.month) : 1);
  return date.year * 10_000 + date.month * 100 + day;
}

function todayOrdinal(today: string): number {
  const [year, month, day] = today.split("-").map(Number);
  return (year ?? 0) * 10_000 + (month ?? 0) * 100 + (day ?? 0);
}

/** A pack marked "EXP 02/2027" may be used until the end of February 2027. */
export function isExpired(expiry: PackDate, today: string): boolean {
  return toOrdinal(expiry, "end") < todayOrdinal(today);
}

/** Days until expiry (negative if expired), using the end of the month for month-only dates. */
export function daysUntilExpiry(expiry: PackDate, today: string): number {
  const end = Date.UTC(expiry.year, expiry.month - 1, expiry.day ?? daysInMonth(expiry.year, expiry.month));
  const [year, month, day] = today.split("-").map(Number);
  const now = Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1);
  return Math.round((end - now) / 86_400_000);
}

export function isInFuture(date: PackDate, today: string): boolean {
  return toOrdinal(date, "start") > todayOrdinal(today);
}

/** True when expiry is not after manufacture (an impossible label). */
export function expiryBeforeManufacture(manufactured: PackDate, expiry: PackDate): boolean {
  return toOrdinal(expiry, "end") <= toOrdinal(manufactured, "start");
}

export function samePackDate(a: PackDate, b: PackDate): boolean {
  return a.year === b.year && a.month === b.month && (a.day === null || b.day === null || a.day === b.day);
}

export function formatPackDate(date: PackDate): string {
  const month = Object.keys(MONTHS).find((key) => key.length === 3 && MONTHS[key] === date.month) ?? String(date.month);
  const label = `${month.charAt(0)}${month.slice(1).toLowerCase()} ${date.year}`;
  return date.day ? `${date.day} ${label}` : label;
}
