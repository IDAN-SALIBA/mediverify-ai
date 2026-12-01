/**
 * Human-readable labels for every enum in the packaging analysis schema.
 * Typed as exhaustive Records, so adding a schema value without a label is a compile error.
 */
import type {
  CheckCategoryValue,
  CheckStatusValue,
  EvidenceBasisValue,
  ImageQualityIssueValue,
  LegibilityValue,
  PackagingViewValue,
  SecurityFeatureValue,
  SeverityValue,
} from "@/lib/ai/schemas/packaging-analysis";

export const CHECK_CATEGORY_LABELS: Record<CheckCategoryValue, string> = {
  typography: "Letters and fonts",
  spelling_and_grammar: "Spelling and grammar",
  print_and_color_quality: "Print and colour quality",
  logo_and_branding: "Logo and branding",
  batch_and_expiry_marking: "Batch number and expiry date",
  regulatory_markings: "Required label details",
  tamper_evidence: "Seal and tampering",
  physical_condition: "Physical condition",
  internal_consistency: "Details match each other",
};

export const CHECK_STATUS_LABELS: Record<CheckStatusValue, string> = {
  no_concern: "Looks fine",
  minor_concern: "Minor concern",
  major_concern: "Serious concern",
  not_assessable: "Can't tell from this photo",
};

export const SEVERITY_LABELS: Record<SeverityValue, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const SEVERITY_ORDER: Record<SeverityValue, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export const EVIDENCE_BASIS_LABELS: Record<EvidenceBasisValue, string> = {
  directly_observed: "Seen directly on the pack",
  compared_to_reference_knowledge: "Compared with how the real pack usually looks (less certain)",
};

export const LEGIBILITY_LABELS: Record<LegibilityValue, string> = {
  clear: "Clear",
  partial: "Partly readable",
  illegible: "Unreadable",
  not_visible: "Not visible",
};

export const IMAGE_QUALITY_ISSUE_LABELS: Record<ImageQualityIssueValue, string> = {
  blurry: "Photo is blurry",
  low_light: "Photo is too dark",
  glare_or_overexposed: "Bright reflection or glare",
  partial_view: "Only part of the pack is visible",
  too_far: "Pack is too far from the camera",
  obstructed: "Something is covering the pack",
  multiple_products: "More than one product in the photo",
  not_medicine_packaging: "This doesn't look like medicine packaging",
};

export const PACKAGING_VIEW_LABELS: Record<PackagingViewValue, string> = {
  outer_box_front: "Front of the box",
  outer_box_back: "Back of the box",
  outer_box_side: "Side of the box",
  blister_pack_front: "Blister pack (tablet side)",
  blister_pack_back: "Blister pack (foil side)",
  bottle_or_container_label: "Bottle or container label",
  sachet: "Sachet",
  tamper_seal: "Tamper seal",
  package_leaflet: "Package leaflet",
  multiple_views: "Several sides",
  unknown: "Unclear",
};

export const SECURITY_FEATURE_LABELS: Record<SecurityFeatureValue, string> = {
  hologram: "Hologram",
  scratch_panel: "Scratch panel",
  qr_or_datamatrix_code: "QR or 2D code",
  linear_barcode: "Barcode",
  tamper_evident_seal: "Tamper-evident seal",
  embossed_or_debossed_text: "Raised or pressed-in text",
  color_shifting_ink: "Colour-shifting ink",
};

export const EXTRACTED_FIELD_LABELS = {
  product_name: "Product name",
  active_ingredients_and_strength: "Active ingredient and strength",
  dosage_form: "Form",
  manufacturer_name: "Manufacturer",
  manufacturer_address: "Manufacturer address",
  nafdac_reg_no: "NAFDAC Reg. No.",
  batch_or_lot_number: "Batch / lot number",
  manufacturing_date: "Manufacturing date",
  expiry_date: "Expiry date",
} as const;

export const BATCH_COMPARISON_LABELS = {
  match: "Batch numbers match wherever they appear",
  mismatch: "Batch numbers do NOT match between locations",
  only_one_location_visible: "Batch number appears in only one place in this photo",
  not_visible: "No batch number visible in this photo",
} as const;
