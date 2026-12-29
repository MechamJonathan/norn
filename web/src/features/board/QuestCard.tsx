import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { KeyboardEvent } from "react";
import { type BoardCard, type QuestStatus, STATUS_LABELS } from "../../shared/api/types";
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
 * One Quest on the board. Drag it or click it anywhere with the mouse. From the keyboard, focus its title:
 * Space picks it up (FR-BOARD-04) and Enter opens it. Only the title is a button, because the card holds
 * another one ("Move to…"), and screen readers can't reach a button inside a button.
 */
export function QuestCard({ card, onOpen, onMoveTo, destinations }: Props) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: card.id });
  const { onKeyDown: onDragKey, ...pointerListeners } = listeners ?? {};

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter") onOpen(card.id);
    onDragKey?.(event);
  }

  return (
    // The mouse can use the whole card; the keyboard has the title.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`${styles.card} ${isDragging ? styles.cardPlaceholder : ""}`}
      {...pointerListeners}
      onClick={() => onOpen(card.id)}
    >
      <CardBody
        card={card}
        menu={<MoveMenu card={card} onMoveTo={onMoveTo} destinations={destinations} />}
        title={
          // dnd-kit's attributes make it a focusable button. Not a <button>: some browsers would also click it when Space drops the card.
          // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
          <div
            ref={setActivatorNodeRef}
            {...attributes}
            className={styles.cardOpen}
            aria-roledescription="draggable Quest"
            aria-label={`${card.key}: ${card.title}`}
            onKeyDown={onKeyDown}
          >
            {card.title}
          </div>
        }
      />
    </li>
  );
}

/**
 * The card's contents, shared by the real card, the floating copy shown while dragging, and the Today view.
 * Today adds `where` (its Saga and column), and passes a `title` that is itself the button that opens the Quest.
 */
export function CardBody({ card, menu, where, title = card.title }: {
  card: BoardCard;
  menu?: React.ReactNode;
  where?: React.ReactNode;
  title?: React.ReactNode;
}) {
  return (
    <div className={styles.cardInner}>
      <div className={styles.cardTop}>
        <span className={styles.cardKey}>{card.key}</span>
        {where}
        <Priority value={card.priority} />
        {menu}
      </div>
      <div className={styles.cardTitle}>{title}</div>
      <CardFoot card={card} />
    </div>
  );
}

/**
 * The card's bottom row: when it's due, how long it has sat in its column, its notes, and its checklist.
 * Each shows only when there's something to say, so a plain card stays plain.
 */
function CardFoot({ card }: { card: BoardCard }) {
  const days = daysInColumn(card);
  const notes = card.noteCount ?? 0;
  if (!card.dueDate && days === null && notes === 0 && card.taskCount === 0) return null;

  return (
    <div className={styles.cardFoot}>
      {card.dueDate && <DueDate date={card.dueDate} state={card.dueState ?? "upcoming"} />}
      {days !== null && <TimeInColumn days={days} status={card.status} />}
      <span className={styles.cardFootEnd}>
        {notes > 0 && <NoteCount count={notes} />}
        {card.taskCount > 0 && <TaskProgress done={card.tasksDone} total={card.taskCount} />}
      </span>
    </div>
  );
}

const DAY = 24 * 60 * 60 * 1000;

/** Whole days since the card entered its column, or null when there's nothing worth showing (FR-QUEST-13). */
function daysInColumn(card: BoardCard): number | null {
  if (!card.inColumnSince || card.status === "urd") return null;   // done is done: how long doesn't matter
  const days = Math.floor((Date.now() - new Date(card.inColumnSince).getTime()) / DAY);
  return days >= 1 ? days : null;                                    // under a day isn't news
}

/** Overdue in red, today in frost, the next two days brighter than the rest. The word always says it too. */
function DueDate({ date, state }: { date: string; state: NonNullable<BoardCard["dueState"]> }) {
  const [text, tone] =
    state === "overdue" ? [`Overdue · ${formatDate(date)}`, styles.dueOverdue]
    : state === "today" ? ["Due today", styles.dueToday]
    : state === "soon" ? [`Due ${dueSoonDay(date)}`, styles.dueSoon]
    : [`Due ${formatDate(date)}`, ""];
  return <span className={`${styles.cardDue} ${tone}`}>{text}</span>;
}

/** "tomorrow", or the weekday for the day after ("Sun"). */
function dueSoonDay(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const due = new Date(y!, m! - 1, d!);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return due.toDateString() === tomorrow.toDateString() ? "tomorrow" : due.toLocaleDateString(undefined, { weekday: "short" });
}

/** "4d" with an hourglass; weeks after two weeks. A week or more reads brighter: it may be stuck. */
function TimeInColumn({ days, status }: { days: number; status: QuestStatus }) {
  const short = days < 14 ? `${days}d` : `${Math.floor(days / 7)}w`;
  const where = status === "backlog" ? "the Backlog" : STATUS_LABELS[status].name;
  const full = `In ${where} for ${days} ${days === 1 ? "day" : "days"}`;
  return (
    <span className={`${styles.cardAge} ${days >= 7 ? styles.cardAgeLong : ""}`}>
      <svg width="11" height="12" viewBox="0 0 14 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M2 1.5h10M2 14.5h10M3 1.5c0 4 4 4.5 4 6.5S3 10.5 3 14.5M11 1.5c0 4-4 4.5-4 6.5s4 2.5 4 6.5" />
      </svg>
      {/* The tooltip sits on the visible text, which screen readers skip; they read the full sentence once. */}
      <span aria-hidden="true" title={full}>{short}</span>
      <span className={styles.srOnly}>{full}</span>
    </span>
  );
}

/** How many notes the Quest Log holds, e.g. a quill and "2". */
function NoteCount({ count }: { count: number }) {
  const full = `${count} ${count === 1 ? "note" : "notes"}`;
  return (
    <span className={styles.cardNotes}>
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M2.5 13.5l2.8-.7 7.9-7.9a1.4 1.4 0 0 0-2-2L3.3 10.8z" />
        <path d="M9.6 4.4l2 2" />
      </svg>
      <span aria-hidden="true" title={full}>{count}</span>
      <span className={styles.srOnly}>{full}</span>
    </span>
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
