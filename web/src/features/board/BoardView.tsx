import {
  type Announcements,
  closestCorners,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  KeyboardSensor,
  PointerSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../shared/api/client";
import { useQueryClient } from "@tanstack/react-query";
import { backlogQuery, useExtras, useMoveQuest } from "../../shared/api/queries";
import { BOARD_STATUSES, type Board, type BoardCard, type BoardStatus, type QuestStatus, STATUS_LABELS } from "../../shared/api/types";
import { useNotices } from "../../shared/ui/notices";
import { type Filters, matches, NO_FILTERS } from "../filters/filters";
import { Column } from "./Column";
import { CardBody } from "./QuestCard";
import { place } from "./place";
import { type Completion, QuestComplete } from "./QuestComplete";
import { StatusBar } from "./StatusBar";
import styles from "./board.module.css";

type Columns = Record<BoardStatus, BoardCard[]>;

function toColumns(board: Board): Columns {
  const columns = { skuld: [], verdandi: [], urd: [] } as Columns;
  for (const { status, quests } of board.columns) {
    if (status !== "backlog") columns[status] = quests;   // a board never has a backlog column, but its type allows one
  }
  return columns;
}

const isStatus = (id: UniqueIdentifier): id is BoardStatus => (BOARD_STATUSES as UniqueIdentifier[]).includes(id);

/**
 * The three columns with drag and drop (design §9.4). The card moves on screen at once
 * (NFR-PERF-03); the server is then told which two cards it now sits between (design §7.3).
 * With filters on, `columns` still holds every card; dragging works with the ones on screen (`shown`), and
 * `place` finds the matching spot in the full column (FR-FILTER-01).
 */
export function BoardView({ board, sagaId, filters = NO_FILTERS, onOpen }: {
  board: Board;
  sagaId: string;
  filters?: Filters;
  onOpen: (id: string) => void;
}) {
  // The server's order, plus a local copy that drags and moves change instantly.
  // The local copy only applies to the board data it was made from: once fresh data
  // arrives from the server (after every move), the server's order wins again.
  const serverColumns = useMemo(() => toColumns(board), [board]);
  const [local, setLocal] = useState<{ base: Board; columns: Columns } | null>(null);
  const columns = local && local.base === board ? local.columns : serverColumns;
  const setColumns = (update: (prev: Columns) => Columns) =>
    setLocal((prev) => ({ base: board, columns: update(prev && prev.base === board ? prev.columns : serverColumns) }));
  const resetToServer = () => setLocal(null);
  const show = (cards: BoardCard[]) => cards.filter((c) => matches(c, filters));
  const shown: Columns = { skuld: show(columns.skuld), verdandi: show(columns.verdandi), urd: show(columns.urd) };

  const [activeId, setActiveId] = useState<string | null>(null);
  const origin = useRef<{ status: BoardStatus; index: number; board: Board; columns: Columns } | null>(null);
  const move = useMoveQuest(sagaId);
  const queryClient = useQueryClient();
  const { notify } = useNotices();
  const extras = useExtras();
  const [completion, setCompletion] = useState<Completion | null>(null);
  const clearCompletion = useCallback(() => setCompletion(null), []);

  // The keyboard handler runs outside React's render, so it reads the latest columns from a ref.
  const columnsRef = useRef(columns);
  useEffect(() => {
    columnsRef.current = columns;
  });

  /**
   * Keyboard moves (FR-BOARD-04): ↑/↓ reorder within a column (dnd-kit's default),
   * ←/→ jump to the neighbouring column. dnd-kit's default ←/→ gets confused by the
   * column drop zones, so we compute the target column ourselves.
   */
  const keyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
    const step = event.code === "ArrowRight" ? 1 : event.code === "ArrowLeft" ? -1 : 0;
    if (step === 0) return sortableKeyboardCoordinates(event, args);

    const { active, droppableRects } = args.context;
    if (!active) return undefined;
    const current = BOARD_STATUSES.find((s) => columnsRef.current[s].some((c) => c.id === active.id));
    const target = current ? BOARD_STATUSES[BOARD_STATUSES.indexOf(current) + step] : undefined;
    const rect = target ? droppableRects.get(target) : undefined;
    if (!rect) return undefined;

    event.preventDefault();
    return { x: rect.left, y: rect.top };
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),   // a click still opens the card
    useSensor(KeyboardSensor, {
      coordinateGetter: keyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },   // Enter opens the card instead
    }),
  );

  const statusOf = (id: UniqueIdentifier): BoardStatus | undefined =>
    isStatus(id) ? id : BOARD_STATUSES.find((s) => columns[s].some((c) => c.id === id));
  const cardOf = (id: UniqueIdentifier) => BOARD_STATUSES.flatMap((s) => columns[s]).find((c) => c.id === id);

  /** Tells the server where the card now sits: between the cards around it in `items` (design §7.3). */
  function commit(card: BoardCard, status: BoardStatus, items: BoardCard[], fromStatus: BoardStatus) {
    const index = items.findIndex((c) => c.id === card.id);
    send(card, status, items[index - 1]?.id ?? null, items[index + 1]?.id ?? null, fromStatus);
  }

  function send(card: BoardCard, status: QuestStatus, aboveId: string | null, belowId: string | null, fromStatus: BoardStatus) {
    move.mutate(
      { id: card.id, version: card.version, toStatus: status, aboveId, belowId },
      {
        onSuccess: () => {
          // FR-BOARD-09: celebrate once the server confirms the Quest is done, however it got there.
          if (status === "urd" && fromStatus !== "urd" && extras.questComplete) {
            setCompletion({ id: Date.now(), questKey: card.key, title: card.title });
          }
          if (status === "backlog") notify({ tone: "info", title: "Sent to the backlog", body: `${card.key} is off the board.` });
        },
        onError: (error) => {
          resetToServer();   // snap back to what's saved; the refetch then shows the latest board (design §7.8)
          notify(
            // 409/412: this tab's view was out of date (FR-BOARD-07). The board is refetched in onSettled.
            error instanceof ApiError && error.isConflict
              ? { tone: "warning", title: "The board changed", body: "It now shows the latest order. Try the move again." }
              : { tone: "error", title: "Couldn't save", body: "Your move was undone so the board matches what's saved." },
          );
        },
      },
    );
  }

  function onDragStart({ active }: DragStartEvent) {
    const status = statusOf(active.id);
    if (!status) return;
    setActiveId(String(active.id));
    origin.current = { status, index: shown[status].findIndex((c) => c.id === active.id), board, columns };
  }

  // While dragging over another column, move the card into it so the drop preview is right.
  function onDragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    const from = statusOf(active.id);
    const to = statusOf(over.id);
    if (!from || !to || from === to) return;

    setColumns((prev) => {
      const card = prev[from].find((c) => c.id === active.id);
      if (!card) return prev;
      const target = show(prev[to]);
      const overIndex = isStatus(over.id) ? target.length : target.findIndex((c) => c.id === over.id);
      const insertAt = overIndex < 0 ? target.length : overIndex;
      return {
        ...prev,
        [from]: prev[from].filter((c) => c.id !== active.id),
        [to]: place(prev[to], { ...card, status: to }, target[insertAt - 1]?.id ?? null, target[insertAt]?.id ?? null),
      };
    });
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    const start = origin.current;
    origin.current = null;
    setActiveId(null);
    if (!over || !start) {
      resetToServer();
      return;
    }

    const status = statusOf(active.id);
    if (!status) return;
    let items = shown[status];
    const oldIndex = items.findIndex((c) => c.id === active.id);
    // Dropped on the column itself (not a card): onDragOver already placed it, so keep its position.
    const overIndex = isStatus(over.id) ? oldIndex : items.findIndex((c) => c.id === over.id);
    if (overIndex >= 0 && overIndex !== oldIndex) items = arrayMove(items, oldIndex, overIndex);

    const newIndex = items.findIndex((c) => c.id === active.id);
    if (status === start.status && newIndex === start.index) {   // dropped where it started: put everything back
      if (start.board === board) setColumns(() => start.columns);
      else resetToServer();
      return;
    }
    const card = items[newIndex]!;
    setColumns((prev) => ({ ...prev, [status]: place(prev[status], card, items[newIndex - 1]?.id ?? null, items[newIndex + 1]?.id ?? null) }));
    commit(card, status, items, start.status);
  }

  // "Move to…" menu (FR-BOARD-04). The Backlog option sends it off the board (FR-BACKLOG-04).
  function moveTo(card: BoardCard, status: QuestStatus, position: "top" | "bottom") {
    if (status === "backlog") {
      void sendToBacklog(card, position);
      return;
    }
    const others = columns[status].filter((c) => c.id !== card.id);
    const moved = { ...card, status };
    const items = position === "top" ? [moved, ...others] : [...others, moved];
    setColumns((prev) => {
      const next = { ...prev };
      for (const s of BOARD_STATUSES) next[s] = prev[s].filter((c) => c.id !== card.id);
      next[status] = items;
      return next;
    });
    commit(moved, status, items, card.status as BoardStatus);
  }

  async function sendToBacklog(card: BoardCard, position: "top" | "bottom") {
    setColumns((prev) => {
      const next = { ...prev };
      for (const s of BOARD_STATUSES) next[s] = prev[s].filter((c) => c.id !== card.id);
      return next;
    });
    try {
      // Its new neighbours are in the backlog, which this page may not have loaded yet.
      const backlog = await queryClient.ensureQueryData(backlogQuery(queryClient, sagaId));
      const [first, last] = [backlog.quests[0], backlog.quests.at(-1)];
      send(card, "backlog", position === "bottom" ? (last?.id ?? null) : null, position === "top" ? (first?.id ?? null) : null,
        card.status as BoardStatus);
    } catch {
      resetToServer();
      notify({ tone: "error", title: "Couldn't save", body: "Your move was undone so the board matches what's saved." });
    }
  }

  // What screen readers hear while dragging (FR-BOARD-04).
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${cardOf(active.id)?.key ?? "Quest"}.`,
    onDragOver: ({ active, over }) => {
      if (!over) return undefined;
      const status = statusOf(over.id);
      if (!status) return undefined;
      const position = shown[status].findIndex((c) => c.id === active.id) + 1;
      return `${cardOf(active.id)?.key ?? "Quest"} is in ${STATUS_LABELS[status].name}, position ${position} of ${shown[status].length}.`;
    },
    onDragEnd: ({ active, over }) => {
      const status = over ? statusOf(over.id) : undefined;
      return status ? `${cardOf(active.id)?.key ?? "Quest"} moved to ${STATUS_LABELS[status].name}.` : "Move cancelled.";
    },
    onDragCancel: () => "Move cancelled.",
  };

  const activeCard = activeId ? cardOf(activeId) : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        origin.current = null;
        setActiveId(null);
        resetToServer();
      }}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable: "Press Space to pick up this Quest, arrow keys to move it, Space again to drop it, Escape to cancel. Press Enter to open it.",
        },
      }}
    >
      <div className={styles.columns}>
        {BOARD_STATUSES.map((status) => (
          <Column key={status} status={status} cards={shown[status]} total={columns[status].length} filters={filters}
            sagaId={sagaId} onOpen={onOpen} onMoveTo={moveTo} />
        ))}
      </div>
      <StatusBar done={columns.urd.length} total={BOARD_STATUSES.reduce((sum, s) => sum + columns[s].length, 0)} />
      <QuestComplete completion={completion} onDone={clearCompletion} />
      <DragOverlay>
        {activeCard ? (
          <div className={`${styles.card} ${styles.cardLifted}`}>
            <CardBody card={activeCard} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
