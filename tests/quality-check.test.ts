import { describe, expect, it } from "vitest";
import { assessImageQuality, type RgbaImage } from "@/lib/image/quality-check";

function makeImage(width: number, height: number, pixel: (x: number, y: number) => number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = pixel(x, y);
      const offset = (y * width + x) * 4;
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  return { data, width, height };
}

/** Sharp, well-lit pattern: alternating 60/200 grey squares, like dark text on a light box. */
const sharpPattern = (x: number, y: number) => ((Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0 ? 60 : 200);

describe("assessImageQuality", () => {
  it("passes a sharp, well-lit image", () => {
    const result = assessImageQuality(makeImage(128, 96, sharpPattern));
    expect(result.passed).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it("flags a dark image as low_light", () => {
    const result = assessImageQuality(makeImage(128, 96, (x, y) => sharpPattern(x, y) / 5));
    expect(result.issues).toContain("low_light");
  });

  it("flags a featureless image as blurry", () => {
    const result = assessImageQuality(makeImage(128, 96, () => 150));
    expect(result.issues).toContain("blurry");
    expect(result.metrics.sharpness).toBe(0);
  });

  it("flags a mostly blown-out image as glare", () => {
    const result = assessImageQuality(makeImage(128, 96, (x, y) => (x < 100 ? 255 : sharpPattern(x, y))));
    expect(result.issues).toContain("glare");
  });

  it("rejects images that are too small to assess", () => {
    expect(() => assessImageQuality(makeImage(2, 2, () => 100))).toThrow();
  });

  it("rejects pixel buffers shorter than the stated dimensions", () => {
    expect(() => assessImageQuality({ data: new Uint8ClampedArray(10), width: 10, height: 10 })).toThrow();
  });
});
