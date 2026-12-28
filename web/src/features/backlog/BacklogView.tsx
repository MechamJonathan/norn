import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "../../shared/api/client";
import { boardQuery, useMoveQuest } from "../../shared/api/queries";
import { type Backlog, type BoardCard, type QuestStatus, STATUS_LABELS } from "../../shared/api/types";
import { Frame } from "../../shared/ui/Frame";
import { useNotices } from "../../shared/ui/notices";
import { RUNES } from "../../shared/ui/runes";
import { type Filters, isFiltering, matches, NO_FILTERS } from "../filters/filters";
import { AddQuest } from "../board/AddQuest";
import boardStyles from "../board/board.module.css";
import { FROM_BACKLOG } from "../board/moveTargets";
import { place } from "../board/place";
import { CardBody, QuestCard } from "../board/QuestCard";

/**
 * A Saga's backlog as one column (FR-BACKLOG-01). Reorder by dragging, by keyboard (Space, ↑/↓, Space)
 * or with "Move to…" (FR-BACKLOG-02); "Move to…" also commits a Quest to the board (FR-BACKLOG-03).
 * Like the board, it changes on screen at once and then tells the server the new neighbours (design §7.3), and
 * with filters on, `cards` still holds every card while dragging works with the ones on screen (`shown`).
 */
export function BacklogView({ backlog, sagaId, filters = NO_FILTERS, onOpen }: {
  backlog: Backlog;
  sagaId: string;
  filters?: Filters;
  onOpen: (id: string) => void;
}) {
  // The server's order, plus a local copy that applies only to the data it was made from (as on the board).
  const [local, setLocal] = useState<{ base: Backlog; cards: BoardCard[] } | null>(null);
  const cards = local && local.base === backlog ? local.cards : backlog.quests;
  const setCards = (next: BoardCard[]) => setLocal({ base: backlog, cards: next });
  const resetToServer = () => setLocal(null);
  const shown = cards.filter((c) => matches(c, filters));

  const move = useMoveQuest(sagaId);
  const queryClient = useQueryClient();
  const { notify } = useNotices();
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),   // a click still opens the card
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },   // Enter opens the card instead
    }),
  );

  function send(card: BoardCard, toStatus: QuestStatus, aboveId: string | null, belowId: string | null) {
    move.mutate(
      { id: card.id, version: card.version, toStatus, aboveId, belowId },
      {
        onSuccess: () => {
          if (toStatus !== "backlog") {
            notify({ tone: "info", title: `Moved to ${STATUS_LABELS[toStatus].name}`, body: `${card.key} is on the board.` });
          }
        },
        onError: (error) => {
          resetToServer();
          notify(
            error instanceof ApiError && error.isConflict
              ? { tone: "warning", title: "The backlog changed", body: "It now shows the latest order. Try the move again." }
              : { tone: "error", title: "Couldn't save", body: "Your move was undone so the backlog matches what's saved." },
          );
        },
      },
    );
  }

  /** Reorders within the backlog and tells the server the card's new neighbours in `next` (all cards, or those shown). */
  function reorder(card: BoardCard, next: BoardCard[]) {
    const index = next.findIndex((c) => c.id === card.id);
    const [aboveId, belowId] = [next[index - 1]?.id ?? null, next[index + 1]?.id ?? null];
    setCards(place(cards, card, aboveId, belowId));
    send(card, "backlog", aboveId, belowId);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null);
    if (!over || active.id === over.id) return;
    const from = shown.findIndex((c) => c.id === active.id);
    const to = shown.findIndex((c) => c.id === over.id);
    if (from < 0 || to < 0) return;
    reorder(shown[from]!, arrayMove(shown, from, to));
  }

  // "Move to…": within the backlog, or onto the board (FR-BACKLOG-03).
  async function moveTo(card: BoardCard, status: QuestStatus, position: "top" | "bottom") {
    const others = cards.filter((c) => c.id !== card.id);
    if (status === "backlog") {
      reorder(card, position === "top" ? [card, ...others] : [...others, card]);
      return;
    }

    setCards(others);
    try {
      // Its new neighbours are in that board column, which this page may not have loaded yet.
      const board = await queryClient.ensureQueryData(boardQuery(queryClient, sagaId));
      const column = board.columns.find((c) => c.status === status)?.quests ?? [];
      send(card, status, position === "bottom" ? (column.at(-1)?.id ?? null) : null, position === "top" ? (column[0]?.id ?? null) : null);
    } catch {
      resetToServer();
      notify({ tone: "error", title: "Couldn't save", body: "Your move was undone so the backlog matches what's saved." });
    }
  }

  const activeCard = activeId ? cards.find((c) => c.id === activeId) : undefined;
  const keyOf = (id: unknown) => cards.find((c) => c.id === id)?.key ?? "Quest";
  const positionOf = (id: unknown) => shown.findIndex((c) => c.id === id) + 1;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={({ active }: DragStartEvent) => setActiveId(String(active.id))}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) => `Picked up ${keyOf(active.id)}.`,
          onDragOver: ({ active, over }) => (over ? `${keyOf(active.id)} is at position ${positionOf(over.id)} of ${shown.length}.` : undefined),
          onDragEnd: ({ active, over }) => (over ? `${keyOf(active.id)} dropped at position ${positionOf(over.id)}.` : "Move cancelled."),
          onDragCancel: () => "Move cancelled.",
        },
        screenReaderInstructions: {
          draggable: "Press Space to pick up this Quest, the up and down arrows to move it, Space again to drop it, Escape to cancel. Press Enter to open it.",
        },
      }}
    >
      <Frame color="#3a424b" className={boardStyles.columnFrame}>
        <section className={boardStyles.column} aria-labelledby="col-backlog">
          <span className={boardStyles.columnRune} aria-hidden="true">{RUNES.backlog}</span>
          <header className={boardStyles.columnHeader}>
            <h2 id="col-backlog" className={boardStyles.columnName}>{STATUS_LABELS.backlog.name}</h2>
            <span className={boardStyles.columnInfo}>
              <span className={boardStyles.columnPlain}>{STATUS_LABELS.backlog.plain}</span>
              {isFiltering(filters)
                ? <span className={boardStyles.columnCount}>{shown.length} of {cards.length}</span>
                : <span className={boardStyles.columnCount} aria-label={`${cards.length} Quests`}>{cards.length}</span>}
            </span>
          </header>

          <AddQuest sagaId={sagaId} status="backlog" filters={filters} />

          <SortableContext items={shown.map((c) => c.id)} strategy={verticalListSortingStrategy}>
            <div className={boardStyles.cardList}>
              {shown.map((card) => (
                <QuestCard key={card.id} card={card} onOpen={onOpen} onMoveTo={moveTo} destinations={FROM_BACKLOG} />
              ))}
              {shown.length === 0 && (
                <div className={boardStyles.emptyColumn}>
                  {cards.length > 0 ? "No Quests match your filters" : "Nothing waiting. Ideas you're not ready to start go here."}
                </div>
              )}
            </div>
          </SortableContext>
        </section>
      </Frame>
      <DragOverlay>
        {activeCard ? (
          <div className={`${boardStyles.card} ${boardStyles.cardLifted}`}>
            <CardBody card={activeCard} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
