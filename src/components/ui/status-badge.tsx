export type StatusTone = "ok" | "warn" | "danger" | "neutral";

const TONE_CLASSES: Record<StatusTone, string> = {
  ok: "bg-ok-soft text-ok border-ok",
  warn: "bg-warn-soft text-warn border-warn",
  danger: "bg-danger-soft text-danger border-danger",
  neutral: "bg-neutral-soft text-neutral border-neutral",
};

/** Icon glyphs give a second, non-colour cue for colour-blind users and low-contrast screens. */
const TONE_ICONS: Record<StatusTone, string> = {
  ok: "✓",
  warn: "!",
  danger: "✕",
  neutral: "–",
};

export function StatusBadge({ tone, label }: { tone: StatusTone; label: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm font-semibold ${TONE_CLASSES[tone]}`}
    >
      <span aria-hidden="true">{TONE_ICONS[tone]}</span>
      {label}
    </span>
  );
}
