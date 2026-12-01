import type { Metadata } from "next";
import type { ReactNode } from "react";
import { card } from "@/components/ui/styles";
import { NAFDAC_COMPLAINTS_LINE } from "@/lib/nafdac/assess";

export const metadata: Metadata = {
  title: "Privacy and how this works",
  description: "What MediVerify AI does with your photos and information, and the limits of its checks.",
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${card} space-y-2`}>
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Privacy and how this works</h1>

      <Section title="Your photos">
        <p>
          Photos are shrunk on your phone, sent securely to our server, checked, and then discarded. We do not save
          them, and we do not use them to train AI.
        </p>
        <p>
          To read the packaging, the photo is sent to our AI provider (Anthropic) for analysis. It is used only to
          produce your result.
        </p>
      </Section>

      <Section title="What we keep">
        <ul className="list-disc space-y-1 pl-5">
          <li>We don&apos;t ask for your name, phone number or location, and you don&apos;t need an account.</li>
          <li>
            To stop misuse, your internet (IP) address is used to count how many checks you make. Those counters reset
            automatically, within a day at most.
          </li>
          <li>
            Our server logs record technical details such as how long a check took and whether it succeeded. They never
            contain your photos.
          </li>
        </ul>
        <p className="text-sm text-ink-muted">
          We aim to handle data in line with the Nigeria Data Protection Act 2023.
        </p>
      </Section>

      <Section title="Where the information comes from">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <span className="font-semibold">Packaging checks:</span> an AI reads the photo and reports what it sees. Fixed
            rules, not the AI, turn those findings into the verdict.
          </li>
          <li>
            <span className="font-semibold">NAFDAC numbers:</span> checked against our copy of NAFDAC&apos;s Greenbook
            register. Each result shows the date of the copy and links to the official Greenbook.
          </li>
          <li>
            <span className="font-semibold">Medicine information:</span> doses are shown only for medicines a licensed
            pharmacist has reviewed. Other medicines get AI-generated general information with no dosing.
          </li>
        </ul>
      </Section>

      <Section title="What these checks cannot do">
        <p>
          MediVerify AI looks for warning signs. It cannot test what is inside a pack, and it cannot prove a medicine is
          genuine, because good fakes can look identical to real packs. It does not replace a pharmacist, a doctor or
          NAFDAC.
        </p>
        <p>
          If you suspect a fake medicine, report it to NAFDAC on {NAFDAC_COMPLAINTS_LINE}.
        </p>
      </Section>
    </div>
  );
}
