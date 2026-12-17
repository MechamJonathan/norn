import { useDroppable } from "@dnd-kit/core";
import { useEffect, useRef } from "react";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { type BoardCard, type QuestStatus, STATUS_LABELS } from "../../shared/api/types";
import { Frame } from "../../shared/ui/Frame";
import { RUNES } from "../../shared/ui/runes";
import { AddQuest } from "./AddQuest";
import type { MoveTo } from "./moveTargets";
import { QuestCard } from "./QuestCard";
import styles from "./board.module.css";

type Props = {
  status: QuestStatus;
  cards: BoardCard[];
  sagaId: string;
  onOpen: (id: string) => void;
  onMoveTo: MoveTo;
  /** Where each card's "Move to…" menu offers to send it. */
  destinations: QuestStatus[];
  /** The Backlog column only: folds it back to its strip. */
  onFold?: () => void;
  /** Focus the fold button when the column appears (it was just unfolded from the keyboard or mouse). */
  focusFold?: boolean;
};

/** One board column (Backlog, Skuld, Verdandi, or Urd), framed, with its rune behind the header. */
export function Column({ status, cards, sagaId, onOpen, onMoveTo, destinations, onFold, focusFold = false }: Props) {
  const foldButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusFold) foldButton.current?.focus();
  }, [focusFold]);
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const label = STATUS_LABELS[status];

  return (
    <Frame color="#3a424b" className={styles.columnFrame}>
      <section className={styles.column} aria-labelledby={`col-${status}`}>
        <span className={styles.columnRune} aria-hidden="true">{RUNES[status]}</span>
        <header className={styles.columnHeader}>
          <h2 id={`col-${status}`} className={styles.columnName}>{label.name}</h2>
          {/* The Norns' names need a plain-English gloss; "Backlog" doesn't. */}
          {status !== "backlog" && <span className={styles.columnPlain}>{label.plain}</span>}
          <span className={styles.columnCount}>{cards.length}</span>
          {onFold && (
            <button ref={foldButton} type="button" className={styles.foldButton} onClick={onFold} aria-expanded={true}
              aria-label="Hide the backlog" title="Hide the backlog">◂</button>
          )}
        </header>

        {(status === "skuld" || status === "backlog") && <AddQuest sagaId={sagaId} status={status} />}

        <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          <div ref={setNodeRef} className={`${styles.cardList} ${isOver ? styles.cardListOver : ""}`}>
            {cards.map((card) => (
              <QuestCard key={card.id} card={card} onOpen={onOpen} onMoveTo={onMoveTo} destinations={destinations} />
            ))}
            {cards.length === 0 && (
              <div className={styles.emptyColumn}>{status === "backlog" ? "Ideas you're not ready to start" : "Drop a Quest here"}</div>
            )}
          </div>
        </SortableContext>
      </section>
    </Frame>
  );
}
