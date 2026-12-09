import type { QuestPriority } from "../api/types";

const COLORS: Record<QuestPriority, string> = {
  urgent: "var(--color-urgent)",
  high: "var(--color-high)",
  medium: "var(--color-medium)",
  low: "var(--color-low)",
};

/** Priority as a diamond *and* a word, never colour alone (FR-QUEST-04, NFR-A11Y-03). */
export function Priority({ value, size = 11 }: { value: QuestPriority; size?: number }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        color: COLORS[value],
        font: `600 ${size}px/1 var(--font-head)`,
        letterSpacing: "0.14em",
        textTransform: "uppercase",
      }}
    >
      <span aria-hidden="true" style={{ width: 6, height: 6, background: COLORS[value], transform: "rotate(45deg)" }} />
      {value}
    </span>
  );
}
