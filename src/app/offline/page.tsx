import type { Metadata } from "next";
import Link from "next/link";
import { card } from "@/components/ui/styles";
import { EMERGENCY_NOTICE } from "@/content/disclaimers";
import { NAFDAC_COMPLAINTS_LINE } from "@/lib/nafdac/assess";

export const metadata: Metadata = { title: "You're offline" };

export default function OfflinePage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">You&apos;re offline</h1>
      <p>Checking a medicine needs an internet connection. When your signal comes back, try again.</p>
      <section className={`${card} space-y-2`}>
        <h2 className="text-lg font-bold">While you wait, check these yourself</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>The medicine name and strength are spelt correctly and printed clearly.</li>
          <li>The batch number and expiry date are printed on both the box and the blister, and they match.</li>
          <li>The expiry date hasn&apos;t passed.</li>
          <li>The seal is unbroken and the pack hasn&apos;t been opened and re-closed.</li>
          <li>A NAFDAC number (for example A4-1234) is printed on the pack.</li>
        </ul>
        <p>If anything looks wrong, don&apos;t take the medicine. Ask a licensed pharmacist.</p>
        <p className="text-sm">NAFDAC complaints line: {NAFDAC_COMPLAINTS_LINE}</p>
      </section>
      <p className="font-semibold">{EMERGENCY_NOTICE}</p>
      <Link href="/" className="font-semibold text-brand underline underline-offset-4">
        Try the home page again
      </Link>
    </div>
  );
}
