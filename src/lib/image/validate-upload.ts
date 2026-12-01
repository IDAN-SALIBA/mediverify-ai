/**
 * Server-side upload validation. The declared MIME type of an upload is chosen by the client
 * and cannot be trusted, so the real format is detected from the file's leading bytes.
 * Dependency-free so it can be unit tested in isolation.
 */
export type SupportedImageMediaType = "image/jpeg" | "image/png" | "image/webp";

export type ImageValidationResult =
  | { ok: true; mediaType: SupportedImageMediaType }
  | { ok: false; reason: "empty" | "too_large" | "unsupported_format" };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((value, index) => bytes[offset + index] === value);
}

function asciiAt(bytes: Uint8Array, offset: number, text: string): boolean {
  return startsWith(
    bytes,
    Array.from(text, (character) => character.charCodeAt(0)),
    offset,
  );
}

export function sniffImageMediaType(bytes: Uint8Array): SupportedImageMediaType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, PNG_SIGNATURE)) return "image/png";
  if (asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "WEBP")) return "image/webp";
  return null;
}

export function validateImageBytes(bytes: Uint8Array, maxBytes: number): ImageValidationResult {
  if (bytes.length === 0) return { ok: false, reason: "empty" };
  if (bytes.length > maxBytes) return { ok: false, reason: "too_large" };
  const mediaType = sniffImageMediaType(bytes);
  if (!mediaType) return { ok: false, reason: "unsupported_format" };
  return { ok: true, mediaType };
}
