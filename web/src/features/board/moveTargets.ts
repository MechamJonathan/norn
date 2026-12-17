import { BOARD_STATUSES, type BoardCard, type QuestStatus } from "../../shared/api/types";

/** Where "Move to…" offers to send a card from the board, and from the backlog (FR-BOARD-04, FR-BACKLOG-02–04). */
export const FROM_BOARD: QuestStatus[] = [...BOARD_STATUSES, "backlog"];
export const FROM_BACKLOG: QuestStatus[] = ["backlog", ...BOARD_STATUSES];

export type MoveTo = (card: BoardCard, status: QuestStatus, position: "top" | "bottom") => void;
