import type { Metadata } from "next";
import { GuidedCheck } from "@/components/check/guided-check";

export const metadata: Metadata = {
  title: "Check a medicine",
  description:
    "Photograph the pack and check the NAFDAC number to get a clear verdict on whether a medicine shows signs of being fake.",
};

export default function CheckPage() {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Check a medicine</h1>
        <p className="text-ink-muted">
          Follow the steps. Your result updates as you add each photo and check the NAFDAC number.
        </p>
      </div>
      <GuidedCheck />
    </div>
  );
}
