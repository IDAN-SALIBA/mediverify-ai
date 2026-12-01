import { describe, expect, it } from "vitest";
import {
  daysUntilExpiry,
  expiryBeforeManufacture,
  formatPackDate,
  isExpired,
  isInFuture,
  parsePackDate,
} from "@/lib/scoring/pack-dates";

describe("parsePackDate", () => {
  it.each([
    ["02/2027", { year: 2027, month: 2, day: null }],
    ["02-27", { year: 2027, month: 2, day: null }],
    ["EXP 02.2027", { year: 2027, month: 2, day: null }],
    ["EXP: 02 2027", { year: 2027, month: 2, day: null }],
    ["EXPIRES 02/2027", { year: 2027, month: 2, day: null }],
    ["Expiry Date: 31/12/2026", { year: 2026, month: 12, day: 31 }],
    ["MFG. DATE 03/2025", { year: 2025, month: 3, day: null }],
    ["MFD: 15-03-25", { year: 2025, month: 3, day: 15 }],
    ["2027-02", { year: 2027, month: 2, day: null }],
    ["2027-02-28", { year: 2027, month: 2, day: 28 }],
    ["FEB 2027", { year: 2027, month: 2, day: null }],
    ["FEB-27", { year: 2027, month: 2, day: null }],
    ["February 2027", { year: 2027, month: 2, day: null }],
    ["28 FEB 2027", { year: 2027, month: 2, day: 28 }],
    ["FEB 28 2027", { year: 2027, month: 2, day: 28 }],
    ["FEB 28, 2027", { year: 2027, month: 2, day: 28 }],
    ["Use by MAY 2027", { year: 2027, month: 5, day: null }],
  ])("parses %j", (input, expected) => {
    expect(parsePackDate(input)).toEqual(expected);
  });

  it.each(["", "13/2027", "31/02/2027", "hello", "A4-1234", "FOO 2027", null])("rejects %j", (input) => {
    expect(parsePackDate(input)).toBeNull();
  });
});

describe("expiry rules", () => {
  it("treats month-only expiry as valid until the end of that month", () => {
    const expiry = parsePackDate("11/2026");
    expect(expiry && isExpired(expiry, "2026-11-30")).toBe(false);
    expect(expiry && isExpired(expiry, "2026-12-01")).toBe(true);
  });

  it("counts days until expiry", () => {
    const expiry = parsePackDate("31/12/2026");
    expect(expiry && daysUntilExpiry(expiry, "2026-12-01")).toBe(30);
  });

  it("detects future manufacturing dates and impossible label dates", () => {
    const future = parsePackDate("01/2027");
    expect(future && isInFuture(future, "2026-11-29")).toBe(true);
    const manufactured = parsePackDate("03/2026");
    const expiry = parsePackDate("02/2026");
    expect(manufactured && expiry && expiryBeforeManufacture(manufactured, expiry)).toBe(true);
  });

  it("formats dates for people", () => {
    expect(formatPackDate({ year: 2027, month: 2, day: null })).toBe("Feb 2027");
    expect(formatPackDate({ year: 2027, month: 2, day: 28 })).toBe("28 Feb 2027");
  });
});
