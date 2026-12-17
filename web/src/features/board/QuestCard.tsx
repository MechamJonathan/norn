import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { KeyboardEvent } from "react";
import type { BoardCard, QuestStatus } from "../../shared/api/types";
import { Priority } from "../../shared/ui/Priority";
import { formatDate } from "./dates";
import { MoveMenu } from "./MoveMenu";
import styles from "./board.module.css";

type Props = {
  card: BoardCard;
  onOpen: (id: string) => void;
  onMoveTo: (card: BoardCard, status: QuestStatus, position: "top" | "bottom") => void;
  /** Where "Move to…" offers to send it (defaults to the board's columns, then the backlog). */
  destinations?: QuestStatus[];
};

/**
 * One Quest on the board. Drag it with the mouse, or focus it and press Space to pick it up
 * with the keyboard (FR-BOARD-04). Click or press Enter to open it.
 */
export function QuestCard({ card, onOpen, onMoveTo, destinations }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id });
  // dnd-kit supplies role="button" and tabIndex=0 so the card is focusable and announced as interactive.
  const { role, tabIndex, ...dndAttributes } = attributes;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" && event.target === event.currentTarget) onOpen(card.id);
  }

  return (
    // The role comes from dnd-kit at runtime (role="button"), which static lint can't see.
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`${styles.card} ${isDragging ? styles.cardPlaceholder : ""}`}
      role={role}
      tabIndex={tabIndex}
      {...dndAttributes}
      {...listeners}
      aria-roledescription="draggable Quest"
      aria-label={`${card.key}: ${card.title}`}
      onClick={() => onOpen(card.id)}
      onKeyDown={(event) => {
        onKeyDown(event);
        listeners?.onKeyDown?.(event);
      }}
    >
      <CardBody card={card} menu={<MoveMenu card={card} onMoveTo={onMoveTo} destinations={destinations} />} />
    </div>
  );
}

/** The card's contents, shared by the real card and the floating copy shown while dragging. */
export function CardBody({ card, menu }: { card: BoardCard; menu?: React.ReactNode }) {
  return (
    <div className={styles.cardInner}>
      <div className={styles.cardTop}>
        <span className={styles.cardKey}>{card.key}</span>
        <Priority value={card.priority} />
        {menu}
      </div>
      <div className={styles.cardTitle}>{card.title}</div>
      {(card.dueDate || card.taskCount > 0) && (
        <div className={styles.cardFoot}>
          {card.dueDate && <span className={styles.cardDue}>Due {formatDate(card.dueDate)}</span>}
          {card.taskCount > 0 && <TaskProgress done={card.tasksDone} total={card.taskCount} />}
        </div>
      )}
    </div>
  );
}

/** Checklist progress on a card, e.g. "2/5" (FR-QUEST-06); frost when every Task is done. */
function TaskProgress({ done, total }: { done: number; total: number }) {
  return (
    <span className={`${styles.cardTasks} ${done === total ? styles.cardTasksDone : ""}`}>
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <rect x="1.5" y="1.5" width="13" height="13" />
        <path d="M4.5 8.2l2.4 2.4 4.6-5" />
      </svg>
      <span aria-hidden="true">{done}/{total}</span>
      <span className={styles.srOnly}>{done} of {total} Tasks done</span>
    </span>
  );
}
