export const DRUG_COPY = {
  reviewedBadge: "Reviewed by a pharmacist",
  draftBanner:
    "DRAFT: not yet reviewed by a pharmacist. You are seeing this only because review mode is on. It is never shown to the public.",
  staleBanner: "The content changed after the pharmacist's approval, so it needs to be reviewed again before the public can see it.",
  changesRequestedBanner: "A pharmacist has asked for changes to this entry. It is not shown to the public.",
  aiBanner:
    "AI-generated general information. No pharmacist has reviewed it, so it gives no dosing. Use the dose on the pack or leaflet, or ask a pharmacist.",
  noDosing: "For how much to take, follow the instructions on the pack or leaflet, or ask a pharmacist or your prescriber.",
  alwaysCheckLabel: "Always follow the label on your own pack and your prescriber's instructions. They take priority over this page.",
  notRecognized: "We couldn't recognise that medicine name.",
  lowConfidence: "The AI was not confident about this medicine. Treat this information with extra care.",
} as const;
