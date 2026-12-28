// Shapes returned by the API (design §6.5). Hand-written for now; M3 generates them from OpenAPI (design §6.6).

export type QuestStatus = "backlog" | "skuld" | "verdandi" | "urd";
export type QuestPriority = "urgent" | "high" | "medium" | "low";
export type BoardStatus = Exclude<QuestStatus, "backlog">;

export type Me = {
  id: string;
  email: string;
  displayName: string;
  timeZone: string;
  mustChangePassword: boolean;
  /** Extras the member can switch off in their settings (FR-AUTH-06). Read them with `useExtras`. */
  showProgressBar: boolean;
  showQuestComplete: boolean;
  showHero: boolean;
};

export type Saga = { id: string; key: string; name: string; color: string; completedAt?: string | null };

/** A row on the Manage Sagas page: the Saga plus how much of it is done. */
export type SagaOverview = Saga & { completedAt: string | null; questCount: number; doneCount: number };

/** `soon` is the next two days, `thisWeek` the rest of the next seven. */
export type DueState = "none" | "overdue" | "today" | "soon" | "thisWeek" | "upcoming";

export type BoardCard = {
  id: string;
  key: string;
  title: string;
  status: QuestStatus;
  priority: QuestPriority;
  dueDate: string | null;
  /** Where the due date stands in the member's time zone, worked out by the server (design §10.1). */
  dueState?: DueState;
  /** Checklist progress (FR-QUEST-06): 0 Tasks means no checklist. */
  taskCount: number;
  tasksDone: number;
  /** When it entered its current column, from the Quest Log; null for Quests older than the log (FR-QUEST-13). */
  inColumnSince?: string | null;
  /** How many notes its Quest Log has (FR-QUEST-13). */
  noteCount?: number;
  /** What a move must send back in If-Match (design §6.4). */
  version: string;
};

export type BoardColumn = { status: BoardStatus; quests: BoardCard[] };
/** A Saga's backlog: Quests not committed to yet, in the member's own order (FR-BACKLOG-01). */
export type Backlog = { saga: Saga; quests: BoardCard[] };
export type Board = { saga: Saga; columns: BoardColumn[] };

/** One Quest that needs attention, with the Saga it belongs to (FR-TODAY-01). */
export type TodayItem = { saga: Saga; quest: BoardCard };
/** `today` is the member's date, decided by the server (design §10.1). */
export type Today = { today: string; overdue: TodayItem[]; dueToday: TodayItem[]; inProgress: TodayItem[] };

export type Quest = {
  id: string;
  key: string;
  sagaId: string;
  number: number;
  title: string;
  description: string | null;
  status: QuestStatus;
  priority: QuestPriority;
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Changes send this back in If-Match; it changes whenever the Quest does (design §6.4). */
  version: string;
};

export const BOARD_STATUSES: BoardStatus[] = ["skuld", "verdandi", "urd"];

export const STATUS_LABELS: Record<QuestStatus, { name: string; plain: string }> = {
  backlog: { name: "Backlog", plain: "Not committed" },
  skuld: { name: "Skuld", plain: "To do" },
  verdandi: { name: "Verdandi", plain: "In progress" },
  urd: { name: "Urd", plain: "Done" },
};

export const PRIORITIES: QuestPriority[] = ["urgent", "high", "medium", "low"];

/** The member's hero (FR-HERO-01). `levelXp`/`nextLevelXp` bound the current level; null next means max level. */
export type HeroCharacter = "male" | "female";

export type Hero = {
  character: HeroCharacter;
  level: number;
  rank: string;
  /** The look shown: the highest of 1, 5, 10 … 50 reached. */
  stage: number;
  questsCompleted: number;
  sagasCompleted: number;
  xp: number;
  levelXp: number;
  nextLevelXp: number | null;
};

/** One step in a Quest's checklist (FR-QUEST-06). */
export type QuestTask = { id: string; title: string; isDone: boolean };

/** What a Quest Log entry records (FR-QUEST-13). */
export type LogKind = "created" | "moved" | "edited" | "task" | "archived" | "restored" | "note";

/** The details of an automatic entry; which fields are set depends on the kind (see the API's LogData). */
export type LogData = {
  field?: "title" | "priority" | "dueDate" | "description" | null;
  from?: string | null;
  to?: string | null;
  action?: "added" | "checked" | "unchecked" | "deleted" | null;
  taskId?: string | null;
  title?: string | null;
};

export type LogEntry = {
  id: string;
  kind: LogKind;
  data: LogData | null;
  body: string | null;
  at: string;
  editedAt: string | null;
};

export type LogPage = { entries: LogEntry[]; hasMore: boolean };
