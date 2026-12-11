import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { type BoardCard, type BoardStatus, STATUS_LABELS } from "../../shared/api/types";
import { Frame } from "../../shared/ui/Frame";
import { RUNES } from "../../shared/ui/runes";
import type { CSSProperties } from "react";
import { AddQuest } from "./AddQuest";
import { QuestCard } from "./QuestCard";
import styles from "./board.module.css";

type Props = {
  status: BoardStatus;
  cards: BoardCard[];
  sagaId: string;
  onOpen: (id: string) => void;
  onMoveTo: (card: BoardCard, status: BoardStatus, position: "top" | "bottom") => void;
};

/** One board column (Skuld, Verdandi, or Urd), framed, with its rune behind the header. */
export function Column({ status, cards, sagaId, onOpen, onMoveTo }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const label = STATUS_LABELS[status];

  return (
    <Frame color="var(--color-column-edge)" fill="var(--color-column)" className={styles.columnFrame}>
      {/* --banner colours the column's hanging banner in the Candlelit theme. */}
      <section
        className={styles.column}
        aria-labelledby={`col-${status}`}
        style={{ "--banner": `var(--banner-${status})` } as CSSProperties}
      >
        <span className={styles.columnRune} aria-hidden="true">{RUNES[status]}</span>
        <header className={styles.columnHeader}>
          <h2 id={`col-${status}`} className={styles.columnName}>{label.name}</h2>
          <span className={styles.columnPlain}>{label.plain}</span>
          <span className={styles.columnCount}>{cards.length}</span>
        </header>

        {status === "skuld" && <AddQuest sagaId={sagaId} status={status} />}

        <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          <div ref={setNodeRef} className={`${styles.cardList} ${isOver ? styles.cardListOver : ""}`}>
            {cards.map((card) => (
              <QuestCard key={card.id} card={card} onOpen={onOpen} onMoveTo={onMoveTo} />
            ))}
            {cards.length === 0 && <div className={styles.emptyColumn}>Drop a Quest here</div>}
          </div>
        </SortableContext>
      </section>
    </Frame>
  );
}
