/**
 * Request/response contracts shared by the API routes and the browser client.
 * This module must stay free of server-only imports so client components can use it.
 */
import type { PackagingAnalysis } from "@/lib/ai/schemas/packaging-analysis";

/* ------------------------------------------------------------------------------------------ */
/* Error codes                                                                                 */
/* ------------------------------------------------------------------------------------------ */

export const API_ERROR_CODES = [
  "INVALID_REQUEST",
  "UNSUPPORTED_IMAGE",
  "PAYLOAD_TOO_LARGE",
  "RATE_LIMITED",
  "AI_UNAVAILABLE",
  "AI_TIMEOUT",
  "AI_INVALID_OUTPUT",
  "CONFIG_ERROR",
  "INTERNAL_ERROR",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** Errors that can only originate in the browser (no server response was received). */
export type ClientOnlyErrorCode = "NETWORK_ERROR" | "REQUEST_TIMEOUT" | "IMAGE_UNREADABLE";

export type ClientErrorCode = ApiErrorCode | ClientOnlyErrorCode;

/** Plain-language messages shown to users. Never include technical detail here. */
export const USER_ERROR_MESSAGES: Record<ClientErrorCode, string> = {
  INVALID_REQUEST: "Something was missing from the request. Please choose the photo again.",
  UNSUPPORTED_IMAGE: "This file isn't a photo we can read. Please use a JPEG, PNG or WebP photo.",
  PAYLOAD_TOO_LARGE: "This photo is too large to send. Please take a new photo and try again.",
  RATE_LIMITED: "You've checked several photos in a short time. Please wait a moment and try again.",
  AI_UNAVAILABLE: "Our checking service is busy right now. Please try again in a minute.",
  AI_TIMEOUT: "The check took too long to finish. Please try again.",
  AI_INVALID_OUTPUT: "We couldn't complete the check for this photo. Please try again, or retake the photo.",
  CONFIG_ERROR: "The service is not set up correctly. Please try again later.",
  INTERNAL_ERROR: "Something went wrong on our side. Please try again.",
  NETWORK_ERROR: "We couldn't reach the internet. Check your connection or data, then try again.",
  REQUEST_TIMEOUT: "Your connection is slow and the check didn't finish. Please try again on a stronger signal.",
  IMAGE_UNREADABLE: "We couldn't open this photo. Please take a new photo with your camera and try again.",
};

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  retryable: boolean;
  retryAfterSeconds?: number;
}

export type ApiResponse<T> =
  | { ok: true; data: T; requestId: string }
  | { ok: false; error: ApiError; requestId: string };

/* ------------------------------------------------------------------------------------------ */
/* Packaging analysis                                                                          */
/* ------------------------------------------------------------------------------------------ */

export interface AnalysisMeta {
  model: string;
  promptVersion: string;
  schemaVersion: string;
  attempts: number;
  durationMs: number;
}

export interface PackagingAnalysisResponseData {
  analysis: PackagingAnalysis;
  meta: AnalysisMeta;
}

export const PACKAGING_UPLOAD_FIELDS = {
  image: "image",
  productName: "productName",
  declaredView: "declaredView",
} as const;

export const DECLARED_VIEW_OPTIONS = [
  { value: "box_front", label: "Front of the box" },
  { value: "box_back", label: "Back of the box" },
  { value: "box_side", label: "Side of the box (batch / expiry)" },
  { value: "blister_front", label: "Blister pack (tablet side)" },
  { value: "blister_back", label: "Blister pack (foil side)" },
  { value: "bottle_label", label: "Bottle or container label" },
  { value: "sachet", label: "Sachet" },
  { value: "seal", label: "Tamper seal" },
  { value: "leaflet", label: "Leaflet inside the pack" },
] as const;

export type DeclaredView = (typeof DECLARED_VIEW_OPTIONS)[number]["value"];

export const DECLARED_VIEW_VALUES = DECLARED_VIEW_OPTIONS.map((option) => option.value) as [
  DeclaredView,
  ...DeclaredView[],
];

export const MAX_PRODUCT_NAME_LENGTH = 80;

/**
 * Upload limits. The browser compresses to ~450 KB, so the server limit only exists to stop
 * abuse. 3.5 MB of raw bytes stays under the vision API's 5 MB base64 image limit and under
 * typical serverless request-body limits.
 */
export const MAX_UPLOAD_BYTES = 3_500_000;
export const MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 64_000;

/* ------------------------------------------------------------------------------------------ */
/* NAFDAC number check                                                                         */
/* ------------------------------------------------------------------------------------------ */

export const MAX_NRN_INPUT_LENGTH = 40;
export const MAX_NAFDAC_REQUEST_BYTES = 4_096;

export interface NafdacCheckRequest {
  regNo: string;
  productName?: string;
}
