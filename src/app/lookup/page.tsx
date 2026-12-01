import type { Metadata } from "next";
import { DrugSearch } from "@/components/lookup/drug-search";
import { MAX_DRUG_QUERY_LENGTH } from "@/lib/drugs/types";

export const metadata: Metadata = {
  title: "Medicine information",
  description: "Look up a medicine's active ingredients, usual dose, warnings and the packaging red flags to check.",
};

export default async function LookupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = Array.isArray(params.q) ? params.q[0] : params.q;
  const initialQuery = (raw ?? "").slice(0, MAX_DRUG_QUERY_LENGTH);

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Medicine information</h1>
        <p className="text-ink-muted">
          See what a medicine contains, how it is usually taken and what to check on the pack before you use it.
        </p>
      </div>
      <DrugSearch initialQuery={initialQuery} />
    </div>
  );
}
