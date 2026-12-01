import type { PrecheckIssue } from "@/lib/image/quality-check";

export const PHOTO_TIPS = [
  "Use daylight or a bright room. Avoid using the flash directly on shiny foil.",
  "Hold the phone about 15 cm (a hand's length) from the pack.",
  "Tap the screen on the printed text so the camera focuses on it.",
  "Fill the photo with one side of the pack. Photograph each side separately.",
  "The side with the batch number and expiry date is the most useful.",
] as const;

export const PRECHECK_MESSAGES: Record<PrecheckIssue, string> = {
  low_light: "The photo looks too dark. Move somewhere brighter and try again.",
  glare: "Part of the photo is washed out by a bright reflection. Tilt the pack slightly away from the light.",
  blurry: "The photo looks blurry. Hold the phone steady and tap the screen on the text to focus.",
};
