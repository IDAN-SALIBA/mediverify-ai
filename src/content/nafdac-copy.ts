import type { SeriesFamily } from "@/lib/nafdac/format-rules";
import type { NameMatchLevel } from "@/lib/nafdac/name-match";
import type { NafdacSignal, RegistryStatus } from "@/lib/nafdac/types";
import type { StatusTone } from "@/components/ui/status-badge";

export const SIGNAL_DISPLAY: Record<NafdacSignal, { tone: StatusTone; label: string }> = {
  consistent: { tone: "ok", label: "Number checks out" },
  inconclusive: { tone: "neutral", label: "Not confirmed" },
  caution: { tone: "warn", label: "Needs a closer look" },
  warning: { tone: "danger", label: "Warning" },
  needs_input: { tone: "neutral", label: "Check the number" },
};

export const SERIES_FAMILY_LABELS: Record<SeriesFamily, string> = {
  medicine: "Registered medicines",
  medical_device: "Medical devices and test kits",
  vaccine_biologic: "Vaccines and biological products",
  veterinary: "Veterinary (animal) products",
  herbal_or_listed: "Herbal products and supplements",
  non_drug: "Food, water, cosmetics or chemicals",
  unknown: "Not a series we recognise",
};

export const REGISTRY_STATUS_LABELS: Record<RegistryStatus, string> = {
  active: "Active",
  inactive: "Inactive",
  unknown: "Status not recorded",
};

export const NAME_MATCH_LABELS: Record<NameMatchLevel, string> = {
  match: "Matches the name you entered",
  ingredient_only: "Matches the ingredient, not the brand",
  none: "Does not match the name you entered",
  not_provided: "No product name entered to compare",
};

export const NAFDAC_HELP = {
  whereToFind:
    'The number is printed on the box or label, usually after "NAFDAC Reg. No." or "NRN". It is short, for example A4-1234, 04-5678 or A11-100249.',
  formatCaveat:
    "A correct-looking number does not prove a medicine is genuine. Counterfeiters often copy real numbers, so we also check who the number is registered to.",
  seriesCaveat:
    "NAFDAC does not publish what each series means. What we show is based on how the series are used in NAFDAC's published register.",
} as const;
