import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation, useNavigate } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { Backlog, Board, BoardCard } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { BacklogPage } from "../backlog/BacklogPage";
import { BoardPage } from "../board/BoardPage";
import { type Filters, matches, NO_FILTERS } from "./filters";

const card = (n: number, title: string, rest: Partial<BoardCard> = {}): BoardCard => ({
  id: `q${n}`, key: `JOB-${n}`, title, status: "skuld", priority: "medium", dueDate: null, dueState: "none",
  taskCount: 0, tasksDone: 0, inColumnSince: null, noteCount: 0, version: `${100 + n}`, ...rest,
});

const overdue = card(1, "Pay rent", { priority: "urgent", dueDate: "2026-12-20", dueState: "overdue" });
const today = card(2, "Call Ada", { priority: "high", dueDate: "2026-12-28", dueState: "today" });
const soon = card(3, "Book train", { dueDate: "2026-12-30", dueState: "soon" });
const thisWeek = card(4, "Send draft", { dueDate: "2027-01-04", dueState: "thisWeek" });
const later = card(5, "Renew passport", { priority: "low", dueDate: "2027-02-01", dueState: "upcoming" });
const undated = card(6, "Read a book", { priority: "low" });
const done = card(7, "Fix resume", { status: "urd", priority: "urgent", dueDate: "2026-12-20", dueState: "none" });

const saga = { id: "saga-1", key: "JOB", name: "Job search", color: "#8ec5e8", completedAt: null };
const board: Board = {
  saga,
  columns: [
    { status: "skuld", quests: [overdue, today, soon, thisWeek, later, undated] },
    { status: "verdandi", quests: [] },
    { status: "urd", quests: [done] },
  ],
};
const backlog: Backlog = { saga, quests: [undated, overdue, later].map((c) => ({ ...c, status: "backlog" })) };

describe("matches (FR-FILTER-01)", () => {
  const all = [overdue, today, soon, thisWeek, later, undated, done];
  it.each<[string, Partial<Filters>, BoardCard[]]>([
    ["no filters", {}, all],
    ["one priority", { priority: ["low"] }, [later, undated]],
    ["several priorities", { priority: ["urgent", "high"] }, [overdue, today, done]],
    ["overdue, never a done Quest", { due: ["overdue"] }, [overdue]],
    ["due today", { due: ["today"] }, [today]],
    ["due this week, from today", { due: ["week"] }, [today, soon, thisWeek]],
    ["no due date", { due: ["none"] }, [undated]],
    ["several due dates", { due: ["overdue", "none"] }, [overdue, undated]],
    ["both kinds together", { priority: ["low"], due: ["none"] }, [undated]],
  ])("%s", (_, filters, expected) => {
    expect(all.filter((c) => matches(c, { ...NO_FILTERS, ...filters }))).toEqual(expected);
  });
});

function mockApi() {
  const moves: unknown[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/move")) {
      moves.push(JSON.parse(String(init?.body)));
      return Response.json({});
    }
    if (url.endsWith("/sagas")) return Response.json([saga]);
    if (url.endsWith("/board")) return Response.json(board);
    if (url.endsWith("/backlog")) return Response.json(backlog);
    if (url.endsWith("/quests")) return Response.json({ ...undated, id: "q9", key: "JOB-9", priority: "medium", sagaId: saga.id }, { status: 201 });
    return Response.json(null);
  });
  return moves;
}

function Address() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="address">{pathname}{decodeURIComponent(search)}</p>
      <button type="button" onClick={() => navigate(-1)}>Browser back</button>
    </>
  );
}

function renderAt(route: string) {
  renderWithApp(
    <>
      <Routes>
        <Route path="/s/:sagaKey/board" element={<BoardPage />} />
        <Route path="/s/:sagaKey/backlog" element={<BacklogPage />} />
      </Routes>
      <Address />
    </>,
    { route },
  );
  return userEvent.setup();
}

const titles = (column: string) =>
  within(screen.getByRole("region", { name: column })).queryAllByRole("button", { name: /^JOB-\d+:/ })
    .map((b) => b.getAttribute("aria-label")!.replace(/^JOB-\d+: /, ""));
const address = () => screen.getByTestId("address").textContent;

describe("Filters on the board and backlog", () => {
  it("shows only matching cards, says so, and clears in one click (FR-FILTER-01)", async () => {
    mockApi();
    const user = renderAt("/s/JOB/board");

    await user.click(await screen.findByRole("button", { name: "Priority Any" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "urgent" }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: "high" }));   // the menu stays open for more
    await user.keyboard("{Escape}");

    expect(titles("Skuld")).toEqual(["Pay rent", "Call Ada"]);
    expect(screen.getByRole("region", { name: "Skuld" })).toHaveTextContent("2 of 6");
    expect(screen.getByRole("region", { name: "Urd" })).toHaveTextContent("1 of 1");
    expect(screen.getByText("Showing 3 of 7 Quests")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Priority Urgent, High" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(titles("Skuld")).toHaveLength(6);
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Priority Any" })).toHaveFocus();
  });

  it("keeps filters in the address, for bookmarks and Back (FR-FILTER-03)", async () => {
    mockApi();
    const user = renderAt("/s/JOB/board?priority=urgent,nonsense&due=overdue");

    await screen.findByRole("region", { name: "Skuld" });
    expect(titles("Skuld")).toEqual(["Pay rent"]);

    await user.click(screen.getByRole("button", { name: "Due date Overdue" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Overdue" }));
    await user.keyboard("{Escape}");
    expect(address()).toBe("/s/JOB/board?priority=urgent");

    await user.click(screen.getByRole("button", { name: "Browser back" }));
    expect(titles("Skuld")).toEqual(["Pay rent"]);
    expect(screen.getByRole("button", { name: "Due date Overdue" })).toBeInTheDocument();
  });

  it("keeps the filters while a Quest is opened", async () => {
    mockApi();
    const user = renderAt("/s/JOB/board?due=today");
    await user.click(await screen.findByRole("button", { name: "JOB-2: Call Ada" }));
    expect(address()).toBe("/s/JOB/board?due=today&q=q2");
  });

  it("filters the backlog, where Move to… top still means the very top", async () => {
    const moves = mockApi();
    const user = renderAt("/s/JOB/backlog?priority=urgent,low&due=overdue");

    await screen.findByRole("region", { name: "Backlog" });
    expect(titles("Backlog")).toEqual(["Pay rent"]);
    expect(screen.getByRole("region", { name: "Backlog" })).toHaveTextContent("1 of 3");

    await user.click(screen.getByRole("button", { name: "Move JOB-1 to…" }));
    await user.click(await screen.findByRole("menuitem", { name: /Backlog · top/ }));
    await waitFor(() => expect(moves).toEqual([{ toStatus: "backlog", aboveId: null, belowId: "q6" }]));   // q6 is hidden
  });

  it("says when no Quests match, and when a new one is hidden", async () => {
    mockApi();
    const user = renderAt("/s/JOB/board?due=today&priority=low");

    const skuld = await screen.findByRole("region", { name: "Skuld" });
    expect(skuld).toHaveTextContent("No Quests match your filters");
    expect(screen.getByRole("region", { name: "Verdandi" })).toHaveTextContent("Drop a Quest here");   // truly empty

    await user.click(within(skuld).getByRole("button", { name: "+ Add Quest" }));
    await user.keyboard("Water plants{Enter}");
    expect(await screen.findByText("JOB-9 doesn't match your filters.")).toBeInTheDocument();
  });
});
