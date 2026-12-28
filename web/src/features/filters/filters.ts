import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import { type BoardCard, type DueState, PRIORITIES, type QuestPriority } from "../../shared/api/types";

/** The due date choices (FR-FILTER-01). The keys are what the address shows. */
export const DUE_FILTERS = { overdue: "Overdue", today: "Due today", week: "Due this week", none: "No due date" };
export type DueFilter = keyof typeof DUE_FILTERS;
const DUE_KEYS = Object.keys(DUE_FILTERS) as DueFilter[];

/** Cards match when they have one of the priorities *and* one of the due dates. An empty list means any. */
export type Filters = { priority: QuestPriority[]; due: DueFilter[] };
export const NO_FILTERS: Filters = { priority: [], due: [] };

export const isFiltering = (filters: Filters) => filters.priority.length + filters.due.length > 0;

/** Today and the next 7 days. The server works out which these are, in the member's time zone (design §10.1). */
const THIS_WEEK: DueState[] = ["today", "soon", "thisWeek"];

export function matches(card: Pick<BoardCard, "priority" | "dueDate" | "dueState">, { priority, due }: Filters): boolean {
  const state = card.dueState ?? "none";   // "none" for a done Quest too, even one with a due date
  return (priority.length === 0 || priority.includes(card.priority))
    && (due.length === 0 || due.some((d) =>
      d === "none" ? card.dueDate === null
      : d === "week" ? THIS_WEEK.includes(state)
      : state === d));
}

/**
 * The filters in this page's address, e.g. `?priority=urgent,high&due=overdue`, so they survive a refresh, can be
 * bookmarked, and go back with Back (FR-FILTER-03). Anything unknown in the address is ignored.
 */
export function useFilters(): [Filters, (next: Filters) => void] {
  const [params, setParams] = useSearchParams();
  const priority = params.get("priority");
  const due = params.get("due");

  const filters = useMemo<Filters>(() => ({
    priority: PRIORITIES.filter((p) => priority?.split(",").includes(p)),
    due: DUE_KEYS.filter((d) => due?.split(",").includes(d)),
  }), [priority, due]);

  const setFilters = useCallback((next: Filters) => {
    setParams((prev) => {
      const params = new URLSearchParams(prev);
      for (const key of ["priority", "due"] as const) {
        if (next[key].length > 0) params.set(key, next[key].join(","));
        else params.delete(key);
      }
      return params;
    });
  }, [setParams]);

  return [filters, setFilters];
}
