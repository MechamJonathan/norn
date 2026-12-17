import { useDroppable } from "@dnd-kit/core";
import { useEffect, useRef } from "react";
import { Frame } from "../../shared/ui/Frame";
import { RUNES } from "../../shared/ui/runes";
import styles from "./board.module.css";

/**
 * The folded backlog: a slim strip on the board's left edge showing how many Quests wait there.
 * Click it to unfold the column. Cards dropped on it go to the top of the backlog (FR-BACKLOG-04).
 */
export function BacklogStrip({ count, onUnfold, focus }: { count: number; onUnfold: () => void; focus: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: "backlog" });
  const button = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (focus) button.current?.focus();   // just folded: keep the keyboard where it was
  }, [focus]);

  return (
    <Frame color="#3a424b" className={styles.stripFrame}>
      <button
        ref={(node) => {
          setNodeRef(node);
          button.current = node;
        }}
        type="button"
        className={`${styles.strip} ${isOver ? styles.stripOver : ""}`}
        onClick={onUnfold}
        aria-expanded={false}
        aria-label={`Show the backlog (${count} ${count === 1 ? "Quest" : "Quests"})`}
        title="Show the backlog"
      >
        <span className={styles.stripArrow} aria-hidden="true">▸</span>
        <span className={styles.stripRune} aria-hidden="true">{RUNES.backlog}</span>
        <span className={styles.stripName} aria-hidden="true">Backlog</span>
        <span className={styles.stripCount} aria-hidden="true">{count}</span>
      </button>
    </Frame>
  );
}
