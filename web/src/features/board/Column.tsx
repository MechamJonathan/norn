import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { type BoardCard, type BoardStatus, type QuestStatus, STATUS_LABELS } from "../../shared/api/types";
import { Frame } from "../../shared/ui/Frame";
import { RUNES } from "../../shared/ui/runes";
import { type Filters, isFiltering } from "../filters/filters";
import { AddQuest } from "./AddQuest";
import { QuestCard } from "./QuestCard";
import styles from "./board.module.css";

type Props = {
  status: BoardStatus;
  /** The cards on screen; `total` counts the ones filters hide too. */
  cards: BoardCard[];
  total: number;
  filters: Filters;
  sagaId: string;
  onOpen: (id: string) => void;
  onMoveTo: (card: BoardCard, status: QuestStatus, position: "top" | "bottom") => void;
};

/** One board column (Skuld, Verdandi, or Urd), framed, with its rune behind the header. */
export function Column({ status, cards, total, filters, sagaId, onOpen, onMoveTo }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const label = STATUS_LABELS[status];

  return (
    <Frame color="#3a424b" className={styles.columnFrame}>
      <section className={styles.column} aria-labelledby={`col-${status}`}>
        <span className={styles.columnRune} aria-hidden="true">{RUNES[status]}</span>
        <header className={styles.columnHeader}>
          <h2 id={`col-${status}`} className={styles.columnName}>{label.name}</h2>
          <span className={styles.columnInfo}>
            <span className={styles.columnPlain}>{label.plain}</span>
            <span className={styles.columnCount}>{isFiltering(filters) ? `${cards.length} of ${total}` : total}</span>
          </span>
        </header>

        {status === "skuld" && <AddQuest sagaId={sagaId} status={status} filters={filters} />}

        <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          <div ref={setNodeRef} className={`${styles.cardList} ${isOver ? styles.cardListOver : ""}`}>
            {cards.map((card) => (
              <QuestCard key={card.id} card={card} onOpen={onOpen} onMoveTo={onMoveTo} />
            ))}
            {cards.length === 0 && <div className={styles.emptyColumn}>{total > 0 ? "No Quests match your filters" : "Drop a Quest here"}</div>}
          </div>
        </SortableContext>
      </section>
    </Frame>
  );
}
