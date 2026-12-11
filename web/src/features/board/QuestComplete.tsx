import { useEffect } from "react";
import { WaxSeal } from "../../shared/ui/Candlelit";
import { RUNES } from "../../shared/ui/runes";
import styles from "./QuestComplete.module.css";

export type Completion = { id: number; questKey: string; title: string };

/**
 * The "Quest complete" moment (FR-BOARD-09). Appears for about 3 seconds whenever a Quest
 * reaches Urd. A newer completion replaces the current one rather than stacking.
 * The live region always exists, so screen readers announce each completion once, politely,
 * without moving focus. Animations switch off for reduced motion (global CSS, NFR-A11Y-04).
 */
export function QuestComplete({ completion, onDone }: { completion: Completion | null; onDone: () => void }) {
  useEffect(() => {
    if (!completion) return;
    const timer = setTimeout(onDone, 3200);
    return () => clearTimeout(timer);
  }, [completion, onDone]);

  return (
    // <output> is a built-in polite live region (role="status").
    <output className={styles.region} aria-live="polite">
      {completion && (
        // A new key restarts the animation when a second Quest completes quickly.
        <div key={completion.id} className={styles.banner}>
          <span className={styles.rune} aria-hidden="true">{RUNES.urd}</span>
          <WaxSeal size={64} className={styles.seal} />
          <div className={styles.heading}>
            <span className={styles.line} aria-hidden="true" />
            <span className={styles.title}>Quest complete</span>
            <span className={styles.line} aria-hidden="true" />
          </div>
          <span className={styles.quest}>
            {completion.questKey} · {completion.title}
          </span>
        </div>
      )}
    </output>
  );
}
