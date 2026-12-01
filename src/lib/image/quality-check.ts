/**
 * On-device photo quality pre-check, run in the browser BEFORE uploading.
 *
 * Why: a dark or blurry photo will be rejected by the vision model anyway. Catching it on the
 * phone saves the user's mobile data, saves an API call, and gives instant feedback.
 *
 * Metrics (computed on a sample resized so its long edge is ANALYSIS_LONG_EDGE pixels, so
 * values are comparable across phone cameras):
 *  - meanLuminance: average brightness 0-255.
 *  - clippedFraction: share of pixels at or near pure white (glare / overexposure).
 *  - sharpness: variance of the Laplacian, a standard focus measure. Blur removes the
 *    edges the Laplacian responds to, so the variance collapses.
 *
 * The default thresholds are deliberately lenient starting points. They will be calibrated
 * against the labelled photo set in /evals, and the UI always offers "send anyway", because
 * a false "too blurry" message is worse than one extra API call.
 *
 * Dependency-free and DOM-free so it runs in unit tests.
 */
export const ANALYSIS_LONG_EDGE = 512;

export type PrecheckIssue = "low_light" | "glare" | "blurry";

export interface RgbaImage {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export interface PrecheckThresholds {
  minMeanLuminance: number;
  clipLuminance: number;
  maxClippedFraction: number;
  minSharpness: number;
}

export const DEFAULT_PRECHECK_THRESHOLDS: PrecheckThresholds = {
  minMeanLuminance: 55,
  clipLuminance: 253,
  maxClippedFraction: 0.3,
  minSharpness: 35,
};

export interface PrecheckMetrics {
  meanLuminance: number;
  clippedFraction: number;
  sharpness: number;
}

export interface PrecheckResult {
  passed: boolean;
  issues: PrecheckIssue[];
  metrics: PrecheckMetrics;
}

function toLuminance(image: RgbaImage): Float32Array {
  const { data, width, height } = image;
  const pixelCount = width * height;
  if (data.length < pixelCount * 4) {
    throw new Error("Image data is shorter than width × height × 4.");
  }
  const luminance = new Float32Array(pixelCount);
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const offset = pixel * 4;
    luminance[pixel] =
      0.299 * (data[offset] ?? 0) + 0.587 * (data[offset + 1] ?? 0) + 0.114 * (data[offset + 2] ?? 0);
  }
  return luminance;
}

function laplacianVariance(luminance: Float32Array, width: number, height: number): number {
  let sum = 0;
  let sumOfSquares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const value =
        (luminance[index - width] ?? 0) +
        (luminance[index + width] ?? 0) +
        (luminance[index - 1] ?? 0) +
        (luminance[index + 1] ?? 0) -
        4 * (luminance[index] ?? 0);
      sum += value;
      sumOfSquares += value * value;
      count += 1;
    }
  }
  if (count === 0) return 0;
  const mean = sum / count;
  return sumOfSquares / count - mean * mean;
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function assessImageQuality(
  image: RgbaImage,
  thresholds: PrecheckThresholds = DEFAULT_PRECHECK_THRESHOLDS,
): PrecheckResult {
  if (image.width < 3 || image.height < 3) {
    throw new Error("Image is too small to assess.");
  }

  const luminance = toLuminance(image);
  let total = 0;
  let clipped = 0;
  for (const value of luminance) {
    total += value;
    if (value >= thresholds.clipLuminance) clipped += 1;
  }

  const metrics: PrecheckMetrics = {
    meanLuminance: round(total / luminance.length, 1),
    clippedFraction: round(clipped / luminance.length, 3),
    sharpness: round(laplacianVariance(luminance, image.width, image.height), 1),
  };

  const issues: PrecheckIssue[] = [];
  if (metrics.meanLuminance < thresholds.minMeanLuminance) issues.push("low_light");
  if (metrics.clippedFraction > thresholds.maxClippedFraction) issues.push("glare");
  if (metrics.sharpness < thresholds.minSharpness) issues.push("blurry");

  return { passed: issues.length === 0, issues, metrics };
}
