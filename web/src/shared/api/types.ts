import type { components } from "./schema";

// The app's names for what the API returns. The shapes themselves are generated from the API's contract (schema.ts,
// design §6.6), so don't describe one by hand here: change the API, then run `npm run update` in web/api-types.

type Schemas = components["schemas"];

export type QuestStatus = Schemas["QuestStatus"];
export type QuestPriority = Schemas["QuestPriority"];
export type BoardStatus = Exclude<QuestStatus, "backlog">;

/** The signed-in member. Read the `show…` extras (FR-AUTH-06) with `useExtras`. */
export type Me = Schemas["MeResponse"];

export type Saga = Schemas["SagaDto"];
/** A row on the Manage Sagas page: the Saga plus how much of it is done. */
export type SagaOverview = Schemas["SagaOverviewDto"];

/** `soon` is the next two days, `thisWeek` the rest of the next seven. */
export type DueState = Schemas["DueState"];

/**
 * `dueState` is worked out by the server, in the member's time zone (design §10.1). `inColumnSince` is null for Quests
 * older than the Quest Log (FR-QUEST-13). A move sends `version` back in If-Match (design §6.4).
 */
export type BoardCard = Schemas["BoardCard"];
export type BoardColumn = Schemas["BoardColumn"];
export type Board = Schemas["BoardDto"];
/** A Saga's backlog: Quests not committed to yet, in the member's own order (FR-BACKLOG-01). */
export type Backlog = Schemas["BacklogDto"];

/** One Quest that needs attention, with the Saga it belongs to (FR-TODAY-01). */
export type TodayItem = Schemas["TodayItem"];
/** `today` is the member's date, decided by the server (design §10.1). */
export type Today = Schemas["TodayDto"];

/** Changes send `version` back in If-Match; it changes whenever the Quest does (design §6.4). */
export type Quest = Schemas["QuestDto"];
/** The fields to change; the rest stay as they are. */
export type QuestPatch = Schemas["QuestPatch"];
/** What comes with a 412: the Quest as it is now. */
export type StaleQuestProblem = Schemas["StaleQuestProblem"];

/** One step in a Quest's checklist (FR-QUEST-06). */
export type QuestTask = Schemas["TaskDto"];

/** The member's hero (FR-HERO-01). `levelXp`/`nextLevelXp` bound the current level; null next means max level. */
export type Hero = Schemas["HeroDto"];
export type HeroCharacter = Schemas["HeroCharacter"];

/** What a Quest Log entry records (FR-QUEST-13). Which `data` fields are set depends on the kind. */
export type LogEntry = Schemas["LogEntryDto"];
export type LogKind = Schemas["LogKind"];
export type LogData = Schemas["LogData"];
export type LogPage = Schemas["LogPage"];

export const BOARD_STATUSES: BoardStatus[] = ["skuld", "verdandi", "urd"];

export const STATUS_LABELS: Record<QuestStatus, { name: string; plain: string }> = {
  backlog: { name: "Backlog", plain: "Not committed" },
  skuld: { name: "Skuld", plain: "To do" },
  verdandi: { name: "Verdandi", plain: "In progress" },
  urd: { name: "Urd", plain: "Done" },
};

export const PRIORITIES: QuestPriority[] = ["urgent", "high", "medium", "low"];
