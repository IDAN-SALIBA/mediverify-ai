/**
 * Browser-only image preparation: decode, fix orientation, resize, compress to JPEG, and
 * produce a small pixel sample for the on-device quality check.
 *
 * Targets:
 * - 1568 px on the long edge: the vision API downscales anything larger, so extra pixels
 *   would only cost upload time.
 * - About 450 KB: a few seconds even on a weak 3G connection.
 * Uses only built-in browser APIs (no library download for the user).
 */
import { MAX_UPLOAD_BYTES } from "@/lib/api/contracts";
import { ANALYSIS_LONG_EDGE, type RgbaImage } from "@/lib/image/quality-check";

export interface PrepareImageOptions {
  maxLongEdge: number;
  targetBytes: number;
  qualitySteps: readonly number[];
}

export const DEFAULT_PREPARE_OPTIONS: PrepareImageOptions = {
  maxLongEdge: 1568,
  targetBytes: 450_000,
  qualitySteps: [0.85, 0.75, 0.65, 0.55],
};

export interface PreparedImage {
  blob: Blob;
  width: number;
  height: number;
  /** Small RGBA sample used by assessImageQuality. */
  analysisSample: RgbaImage;
}

export type ImagePreparationFailure = "decode_failed" | "canvas_unavailable" | "encode_failed";

export class ImagePreparationError extends Error {
  readonly reason: ImagePreparationFailure;

  constructor(reason: ImagePreparationFailure, message: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = "ImagePreparationError";
    this.reason = reason;
  }
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

async function decodeWithImageElement(file: Blob): Promise<DecodedImage> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.decoding = "async";
  image.src = url;
  try {
    await image.decode();
  } catch (error) {
    URL.revokeObjectURL(url);
    throw new ImagePreparationError("decode_failed", "The browser could not decode this image.", error);
  }
  return {
    source: image,
    width: image.naturalWidth,
    height: image.naturalHeight,
    release: () => URL.revokeObjectURL(url),
  };
}

/** Prefers createImageBitmap (fast, applies EXIF rotation); falls back to <img> for older browsers. */
async function decodeImage(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // Some browsers reject the options object or certain formats; fall through.
    }
  }
  return decodeWithImageElement(file);
}

function scaledSize(width: number, height: number, maxLongEdge: number): { width: number; height: number } {
  const scale = Math.min(1, maxLongEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function drawToCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: false });
  if (!context) {
    throw new ImagePreparationError("canvas_unavailable", "Canvas 2D is not available in this browser.");
  }
  // White background so transparent PNGs do not turn black when encoded as JPEG.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  return { canvas, context };
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new ImagePreparationError("encode_failed", "The browser could not encode the image."));
      },
      "image/jpeg",
      quality,
    );
  });
}

async function encodeWithinBudget(
  canvas: HTMLCanvasElement,
  options: PrepareImageOptions,
): Promise<Blob | null> {
  let smallest: Blob | null = null;
  for (const quality of options.qualitySteps) {
    const blob = await canvasToJpeg(canvas, quality);
    if (!smallest || blob.size < smallest.size) smallest = blob;
    if (blob.size <= options.targetBytes) return blob;
  }
  return smallest && smallest.size <= MAX_UPLOAD_BYTES ? smallest : null;
}

function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

function buildAnalysisSample(source: CanvasImageSource, width: number, height: number): RgbaImage {
  const size = scaledSize(width, height, ANALYSIS_LONG_EDGE);
  const { canvas, context } = drawToCanvas(source, size.width, size.height);
  const pixels = context.getImageData(0, 0, size.width, size.height);
  releaseCanvas(canvas);
  return { data: pixels.data, width: pixels.width, height: pixels.height };
}

export async function prepareImage(
  file: Blob,
  options: PrepareImageOptions = DEFAULT_PREPARE_OPTIONS,
): Promise<PreparedImage> {
  const decoded = await decodeImage(file);

  try {
    if (decoded.width === 0 || decoded.height === 0) {
      throw new ImagePreparationError("decode_failed", "The image has no pixels.");
    }

    const analysisSample = buildAnalysisSample(decoded.source, decoded.width, decoded.height);

    let size = scaledSize(decoded.width, decoded.height, options.maxLongEdge);
    for (let pass = 0; pass < 2; pass += 1) {
      const { canvas } = drawToCanvas(decoded.source, size.width, size.height);
      try {
        const blob = await encodeWithinBudget(canvas, options);
        if (blob) return { blob, width: size.width, height: size.height, analysisSample };
      } finally {
        releaseCanvas(canvas);
      }
      size = { width: Math.round(size.width * 0.75), height: Math.round(size.height * 0.75) };
    }

    throw new ImagePreparationError("encode_failed", "Could not compress the image enough to upload.");
  } finally {
    decoded.release();
  }
}
