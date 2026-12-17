import {
  type Announcements,
  closestCorners,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../shared/api/client";
import { useMoveQuest } from "../../shared/api/queries";
import { type Backlog, BOARD_STATUSES, type Board, type BoardCard, type QuestStatus, STATUS_LABELS } from "../../shared/api/types";
import { useNotices } from "../../shared/ui/notices";
import { useBacklogOpen } from "./backlogOpen";
import { BacklogStrip } from "./BacklogStrip";
import { Column } from "./Column";
import { FROM_BACKLOG, FROM_BOARD } from "./moveTargets";
import { CardBody } from "./QuestCard";
import { type Completion, QuestComplete } from "./QuestComplete";
import { StatusBar } from "./StatusBar";
import styles from "./board.module.css";

/** Every list a card can sit in on this page: the backlog (left, folds away) and the three Norns. */
const STATUSES: QuestStatus[] = ["backlog", ...BOARD_STATUSES];

type Columns = Record<QuestStatus, BoardCard[]>;

function toColumns(board: Board, backlog: Backlog): Columns {
  const columns = { backlog: backlog.quests, skuld: [], verdandi: [], urd: [] } as Columns;
  for (const column of board.columns) columns[column.status] = column.quests;
  return columns;
}

const isStatus = (id: UniqueIdentifier): id is QuestStatus => (STATUSES as UniqueIdentifier[]).includes(id);

/**
 * The board with drag and drop (design §9.4): the three Norns, plus the Saga's backlog as a column on the
 * left that folds away to a slim strip (FR-BACKLOG-01). Cards move freely between all four. A card moves
 * on screen at once (NFR-PERF-03); the server is then told which two cards it now sits between (design §7.3).
 */
export function BoardView({
  board,
  backlog,
  sagaId,
  onOpen,
}: {
  board: Board;
  backlog: Backlog;
  sagaId: string;
  onOpen: (id: string) => void;
}) {
  const move = useMoveQuest(sagaId);

  // The server's order, plus a local copy that drags and moves change instantly. The local copy is kept
  // while moves are saving (the board and backlog refetch separately, and a half-updated mix would show a
  // card twice); after that, fresh data from the server wins.
  const serverColumns = useMemo(() => toColumns(board, backlog), [board, backlog]);
  const [local, setLocal] = useState<{ board: Board; backlog: Backlog; columns: Columns } | null>(null);
  const keep = (l: typeof local): l is NonNullable<typeof local> =>
    !!l && (move.isPending || (l.board === board && l.backlog === backlog));
  const columns = keep(local) ? local.columns : serverColumns;
  const setColumns = (update: (prev: Columns) => Columns) =>
    setLocal((prev) => ({ board, backlog, columns: update(keep(prev) ? prev.columns : serverColumns) }));
  const resetToServer = () => setLocal(null);

  const [backlogOpen, toggle] = useBacklogOpen();
  // After a fold or unfold, the button just pressed is gone, so focus moves to the one that replaced it.
  const [toggled, setToggled] = useState(false);
  const toggleBacklog = () => {
    setToggled(true);
    toggle();
  };
  // The lists on screen, left to right. A folded backlog still takes drops on its strip, but isn't a stop for ←/→.
  const visible = backlogOpen ? STATUSES : BOARD_STATUSES;

  const [activeId, setActiveId] = useState<string | null>(null);
  const origin = useRef<{ status: QuestStatus; index: number } | null>(null);
  const { notify } = useNotices();
  const [completion, setCompletion] = useState<Completion | null>(null);
  const clearCompletion = useCallback(() => setCompletion(null), []);

  // The keyboard handler runs outside React's render, so it reads the latest values from a ref.
  const latest = useRef({ columns, visible });
  useEffect(() => {
    latest.current = { columns, visible };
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
    const { columns: now, visible: order } = latest.current;
    const current = order.find((s) => now[s].some((c) => c.id === active.id));
    const target = current ? order[order.indexOf(current) + step] : undefined;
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

  // Columns are matched by the dragged card's corners, which suits wide columns. The folded strip is too
  // narrow for that, so it wins whenever the pointer itself is over it.
  const collisionDetection: CollisionDetection = (args) => {
    const strip = backlogOpen ? undefined : pointerWithin(args).find((c) => c.id === "backlog");
    return strip ? [strip] : closestCorners(args);
  };

  const statusOf = (id: UniqueIdentifier): QuestStatus | undefined =>
    isStatus(id) ? id : STATUSES.find((s) => columns[s].some((c) => c.id === id));
  const cardOf = (id: UniqueIdentifier) => STATUSES.flatMap((s) => columns[s]).find((c) => c.id === id);

  /** Tells the server where the card now sits: between the cards around it in `items` (design §7.3). */
  function commit(card: BoardCard, status: QuestStatus, items: BoardCard[], fromStatus: QuestStatus) {
    const index = items.findIndex((c) => c.id === card.id);
    move.mutate(
      { id: card.id, version: card.version, toStatus: status, aboveId: items[index - 1]?.id ?? null, belowId: items[index + 1]?.id ?? null },
      {
        onSuccess: () => {
          // FR-BOARD-09: celebrate once the server confirms the Quest is done, however it got there.
          if (status === "urd" && fromStatus !== "urd") {
            setCompletion({ id: Date.now(), questKey: card.key, title: card.title });
          }
          // A folded backlog doesn't show where the card went, so say so (FR-BACKLOG-04).
          if (status === "backlog" && fromStatus !== "backlog" && !latest.current.visible.includes("backlog")) {
            notify({ tone: "info", title: "Sent to the backlog", body: `${card.key} is off the board.` });
          }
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
    origin.current = { status, index: columns[status].findIndex((c) => c.id === active.id) };
  }

  // While dragging over another column, move the card into it so the drop preview is right.
  function onDragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    const from = statusOf(active.id);
    const to = statusOf(over.id);
    if (!from || !to || from === to) return;
    // The folded backlog has no list to preview the card in (the dragged card would vanish); onDragEnd handles the drop.
    if (to === "backlog" && !backlogOpen) return;

    setColumns((prev) => {
      const card = prev[from].find((c) => c.id === active.id);
      if (!card) return prev;
      const target = prev[to];
      const overIndex = isStatus(over.id) ? target.length : target.findIndex((c) => c.id === over.id);
      const insertAt = overIndex < 0 ? target.length : overIndex;
      return {
        ...prev,
        [from]: prev[from].filter((c) => c.id !== active.id),
        [to]: [...target.slice(0, insertAt), { ...card, status: to }, ...target.slice(insertAt)],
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

    // Dropped on the folded backlog's strip: it goes on top, where you'll see it when you unfold.
    if (over.id === "backlog" && !backlogOpen) {
      const card = cardOf(active.id);
      if (card) moveTo(card, "backlog", "top", start.status);
      return;
    }

    const status = statusOf(active.id);
    if (!status) return;
    let items = columns[status];
    const oldIndex = items.findIndex((c) => c.id === active.id);
    // Dropped on the column itself (not a card): onDragOver already placed it, so keep its position.
    const overIndex = isStatus(over.id) ? oldIndex : items.findIndex((c) => c.id === over.id);
    if (overIndex >= 0 && overIndex !== oldIndex) {
      items = arrayMove(items, oldIndex, overIndex);
      setColumns((prev) => ({ ...prev, [status]: items }));
    }

    const newIndex = items.findIndex((c) => c.id === active.id);
    if (status === start.status && newIndex === start.index) return;   // dropped where it started
    commit(items[newIndex]!, status, items, start.status);
  }

  // "Move to…" menu (FR-BOARD-04, FR-BACKLOG-02–04): top or bottom of any column, the backlog included.
  function moveTo(card: BoardCard, status: QuestStatus, position: "top" | "bottom", fromStatus = card.status) {
    const others = columns[status].filter((c) => c.id !== card.id);
    const moved = { ...card, status };
    const items = position === "top" ? [moved, ...others] : [...others, moved];
    setColumns((prev) => {
      const next = { ...prev };
      for (const s of STATUSES) next[s] = prev[s].filter((c) => c.id !== card.id);
      next[status] = items;
      return next;
    });
    commit(moved, status, items, fromStatus);
  }

  // What screen readers hear while dragging (FR-BOARD-04).
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${cardOf(active.id)?.key ?? "Quest"}.`,
    onDragOver: ({ active, over }) => {
      if (!over) return undefined;
      const status = statusOf(over.id);
      if (!status) return undefined;
      const position = columns[status].findIndex((c) => c.id === active.id) + 1;
      return `${cardOf(active.id)?.key ?? "Quest"} is in ${STATUS_LABELS[status].name}, position ${position} of ${columns[status].length}.`;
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
      collisionDetection={collisionDetection}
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
      <div className={`${styles.columns} ${backlogOpen ? styles.withBacklog : styles.withStrip}`}>
        {backlogOpen ? (
          <Column
            status="backlog"
            cards={columns.backlog}
            sagaId={sagaId}
            onOpen={onOpen}
            onMoveTo={moveTo}
            destinations={FROM_BACKLOG}
            onFold={toggleBacklog}
            focusFold={toggled}
          />
        ) : (
          <BacklogStrip count={columns.backlog.length} onUnfold={toggleBacklog} focus={toggled} />
        )}
        {BOARD_STATUSES.map((status) => (
          <Column key={status} status={status} cards={columns[status]} sagaId={sagaId} onOpen={onOpen} onMoveTo={moveTo} destinations={FROM_BOARD} />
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
