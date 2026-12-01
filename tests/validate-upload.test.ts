import { describe, expect, it } from "vitest";
import { sniffImageMediaType, validateImageBytes } from "@/lib/image/validate-upload";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP = new Uint8Array([...Buffer.from("RIFF"), 0x24, 0x00, 0x00, 0x00, ...Buffer.from("WEBPVP8 ")]);
const PDF = new Uint8Array([...Buffer.from("%PDF-1.7")]);

describe("sniffImageMediaType", () => {
  it("detects JPEG, PNG and WebP from magic bytes", () => {
    expect(sniffImageMediaType(JPEG)).toBe("image/jpeg");
    expect(sniffImageMediaType(PNG)).toBe("image/png");
    expect(sniffImageMediaType(WEBP)).toBe("image/webp");
  });

  it("rejects other formats regardless of file name or declared type", () => {
    expect(sniffImageMediaType(PDF)).toBeNull();
    expect(sniffImageMediaType(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });
});

describe("validateImageBytes", () => {
  it("reports empty, oversized and unsupported uploads", () => {
    expect(validateImageBytes(new Uint8Array(), 100)).toEqual({ ok: false, reason: "empty" });
    expect(validateImageBytes(new Uint8Array(200).fill(0xff), 100)).toEqual({ ok: false, reason: "too_large" });
    expect(validateImageBytes(PDF, 100)).toEqual({ ok: false, reason: "unsupported_format" });
  });

  it("accepts a supported image within the limit", () => {
    expect(validateImageBytes(JPEG, 100)).toEqual({ ok: true, mediaType: "image/jpeg" });
  });
});
