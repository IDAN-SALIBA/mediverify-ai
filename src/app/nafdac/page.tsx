import type { Metadata } from "next";
import { NafdacCheckForm } from "@/components/nafdac/nafdac-check-form";
import { MAX_NRN_INPUT_LENGTH, MAX_PRODUCT_NAME_LENGTH } from "@/lib/api/contracts";

export const metadata: Metadata = {
  title: "Check a NAFDAC number",
  description: "Check a NAFDAC registration number and see which product it is registered to.",
};

function firstParam(value: string | string[] | undefined, maxLength: number): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? "").slice(0, maxLength);
}

export default async function NafdacPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const regNo = firstParam(params.regNo, MAX_NRN_INPUT_LENGTH);
  const productName = firstParam(params.product, MAX_PRODUCT_NAME_LENGTH);

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Check a NAFDAC number</h1>
        <p className="text-ink-muted">
          Enter the registration number from the pack. We check its format and who it is registered to in NAFDAC&apos;s
          register.
        </p>
      </div>
      <NafdacCheckForm initialRegNo={regNo} initialProductName={productName} />
    </div>
  );
}
