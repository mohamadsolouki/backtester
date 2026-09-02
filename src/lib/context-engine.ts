import type { Grade } from "@/lib/domain";

/**
 * Confirmation score for an opportunity: the sum of enabled tag weights.
 *
 * Contrarian tags carry a negative weight, so a setup with a strong signal and
 * a strong counter-signal nets out rather than reading as confirmed.
 */
export function countConfirmations(
  tags: { enabled: boolean; weight: number }[],
) {
  return tags.reduce((total, tag) => total + (tag.enabled ? tag.weight : 0), 0);
}

export function gradeTone(grade: Grade) {
  if (grade.startsWith("A")) return "text-[var(--teal-dark)] bg-[var(--teal)]/10 border-[var(--teal)]/30";
  if (grade.startsWith("B")) return "text-[var(--amber)] bg-[var(--amber)]/10 border-[var(--amber)]/30";
  return "text-[var(--red)] bg-[var(--red)]/10 border-[var(--red)]/30";
}
