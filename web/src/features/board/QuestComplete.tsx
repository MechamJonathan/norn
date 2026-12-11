import { useEffect } from "react";
import styles from "./QuestComplete.module.css";

export type Completion = { id: number; questKey: string; title: string };

/** How long the moment stays on screen (fade in, hold, fade out). Matches the CSS animation. */
const DURATION_MS = 4600;

/**
 * The "Quest completed" moment (FR-BOARD-09): large, centred, glowing text with flourishes,
 * in the spirit of an RPG quest notification. Appears whenever a Quest reaches Urd; a newer
 * completion replaces the current one rather than stacking. The <output> live region always
 * exists, so screen readers announce each completion once, politely, without moving focus.
 * With reduced motion it simply appears and disappears (NFR-A11Y-04).
 */
export function QuestComplete({ completion, onDone }: { completion: Completion | null; onDone: () => void }) {
  useEffect(() => {
    if (!completion) return;
    const timer = setTimeout(onDone, DURATION_MS);
    return () => clearTimeout(timer);
  }, [completion, onDone]);

  return (
    // <output> is a built-in polite live region (role="status").
    <output className={styles.region} aria-live="polite">
      {completion && (
        // A new key restarts the animation when a second Quest completes quickly.
        <div key={completion.id} className={styles.moment}>
          <div className={styles.heading}>
            <Flourish side="left" />
            <span className={styles.title}>Quest completed</span>
            <Flourish side="right" />
          </div>
          <span className={styles.quest}>
            <span className={styles.key}>{completion.questKey}</span> {completion.title}
          </span>
        </div>
      )}
    </output>
  );
}

/** Original flourish: a line that ends in a diamond, with a smaller diamond along the way. */
function Flourish({ side }: { side: "left" | "right" }) {
  return (
    <svg className={`${styles.flourish} ${styles[side]}`} viewBox="0 0 160 12" aria-hidden="true">
      {/* Drawn pointing right; mirrored inside the SVG for the left side so the diamond faces outward. */}
      <g transform={side === "left" ? "translate(160 0) scale(-1 1)" : undefined}>
        <path d="M0 6 H138" stroke="var(--color-silver-line)" strokeWidth="1" />
        <path d="M116 6 L120 2.5 L124 6 L120 9.5 Z" fill="var(--color-silver)" />
        <path d="M140 6 L147 0.5 L154 6 L147 11.5 Z" fill="none" stroke="var(--color-white)" strokeWidth="1" />
        <path d="M144.5 6 L147 4 L149.5 6 L147 8 Z" fill="var(--color-white)" />
      </g>
    </svg>
  );
}
