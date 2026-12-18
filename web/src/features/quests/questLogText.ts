import type { LogEntry, QuestStatus } from "../../shared/api/types";
import { STATUS_LABELS } from "../../shared/api/types";

const statusName = (status: string | null | undefined) => STATUS_LABELS[(status ?? "skuld") as QuestStatus]?.name ?? status ?? "";
const capitalized = (word: string | null | undefined) => (word ? word[0]!.toUpperCase() + word.slice(1) : "");

/** "2026-12-31" → "Dec 31". A plain date: no time zone shifts it. */
function shortDate(date: string | null | undefined) {
  if (!date) return "";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** What an automatic entry says, e.g. "Moved from Skuld to Verdandi" (FR-QUEST-13). */
export function describe(entry: LogEntry): string {
  const d = entry.data ?? {};
  switch (entry.kind) {
    case "created":
      return d.to === "backlog" ? "Created in the Backlog" : `Created in ${statusName(d.to)}`;
    case "moved":
      if (d.to === "backlog") return "Sent to the Backlog";
      if (d.from === "backlog") return `Committed to ${statusName(d.to)}`;
      if (d.to === "urd") return `Completed: moved from ${statusName(d.from)} to Urd`;
      if (d.from === "urd") return `Reopened: moved from Urd to ${statusName(d.to)}`;
      return `Moved from ${statusName(d.from)} to ${statusName(d.to)}`;
    case "edited":
      switch (d.field) {
        case "description":
          return "Description edited";
        case "title":
          return `Title changed from “${d.from}” to “${d.to}”`;
        case "priority":
          return `Priority changed from ${capitalized(d.from)} to ${capitalized(d.to)}`;
        case "dueDate":
          if (!d.from) return `Due date set to ${shortDate(d.to)}`;
          if (!d.to) return `Due date cleared (was ${shortDate(d.from)})`;
          return `Due date changed from ${shortDate(d.from)} to ${shortDate(d.to)}`;
        default:
          return "Edited";
      }
    case "task": {
      const verb = { added: "Task added", checked: "Task done", unchecked: "Task reopened", deleted: "Task deleted" }[d.action ?? "added"];
      return `${verb}: “${d.title}”`;
    }
    case "archived":
      return "Archived";
    case "restored":
      return "Restored from the archive";
    default:
      return "";
  }
}
