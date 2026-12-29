import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { BoardCard, Me, Today, TodayItem } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { TodayPage } from "./TodayPage";

const job = { id: "saga-1", key: "JOB", name: "Job search", color: "#8ec5e8", completedAt: null };
const thesis = { id: "saga-2", key: "THES", name: "Thesis", color: "#8ec5e8", completedAt: null };

const item = (saga: typeof job, n: number, title: string, card: Partial<BoardCard> = {}): TodayItem => ({
  saga,
  quest: {
    id: `${saga.key}${n}`, key: `${saga.key}-${n}`, title, status: "skuld", priority: "medium", dueDate: null, dueState: "none",
    taskCount: 0, tasksDone: 0, inColumnSince: null, noteCount: 0, version: `${100 + n}`, ...card,
  },
});

const today: Today = {
  today: "2026-12-28",
  overdue: [item(job, 1, "Apply to Acme", { dueDate: "2026-12-20", dueState: "overdue" })],
  dueToday: [item(thesis, 1, "Send draft", { dueDate: "2026-12-28", dueState: "today" })],
  inProgress: [item(thesis, 2, "Write chapter 2", { status: "verdandi" })],
};
const nothing: Today = { today: "2026-12-28", overdue: [], dueToday: [], inProgress: [] };

/**
 * Answers GET /today with `view`. A move waits until the test calls `answer`, which says how it went and
 * what GET /today shows from then on; until then, only the page's own change is on screen.
 */
function mockApi(view: Today, me: Partial<Me> | null = null) {
  const moves: { url: string; body: unknown; version: string | null }[] = [];
  let respond: (status: number) => void = () => {};
  const answer = (status: number, next: Today) => {
    view = next;
    respond(status);
  };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/move")) {
      moves.push({ url, body: JSON.parse(String(init?.body)), version: new Headers(init?.headers).get("If-Match") });
      const status = await new Promise<number>((resolve) => { respond = resolve; });
      return Response.json(status === 200 ? {} : { title: "Changed", status }, { status });
    }
    if (url.endsWith("/today")) return Response.json(view);
    if (url.endsWith("/tasks")) return Response.json([]);
    if (url.endsWith("/log")) return Response.json({ entries: [], hasMore: false });
    if (url.includes("/quests/")) {
      return Response.json({
        id: "JOB1", key: "JOB-1", sagaId: "saga-1", number: 1, title: "Apply to Acme", description: null, status: "skuld", priority: "medium",
        dueDate: "2026-12-20", completedAt: null, createdAt: "2026-12-12T10:00:00Z", updatedAt: "2026-12-12T10:00:00Z", version: "101",
      });
    }
    if (url.endsWith("/auth/me")) return Response.json(me);
    return Response.json(null);
  });
  return { moves, answer };
}

const group = (name: string) => screen.getByRole("region", { name });

async function move(questKey: string, to: RegExp) {
  await userEvent.click(await screen.findByRole("button", { name: `Move ${questKey} to…` }));
  await userEvent.click(await screen.findByRole("menuitem", { name: to }));
}

describe("TodayPage", () => {
  it("shows the three groups in order, each Quest with its ID, Saga, priority and due date (FR-TODAY-01)", async () => {
    mockApi(today);
    renderWithApp(<TodayPage />);

    await screen.findByRole("region", { name: "Overdue" });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Overdue", "Due today", "In progress"]);
    expect(screen.getByText(/Monday, December 28/)).toBeInTheDocument();   // the server's date, not this computer's

    const card = within(group("Overdue")).getByRole("listitem");
    for (const text of ["JOB-1", "Job search · Skuld", "medium", "Apply to Acme", "Overdue · Dec 20"]) expect(card).toHaveTextContent(text);
    expect(group("Due today")).toHaveTextContent("Send draft");
    expect(group("In progress")).toHaveTextContent("Write chapter 2");
  });

  it("says so when nothing needs you (FR-TODAY-01)", async () => {
    mockApi(nothing);
    renderWithApp(<TodayPage />);

    expect(await screen.findByRole("heading", { name: "Nothing needs you today" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Overdue" })).not.toBeInTheDocument();
  });

  it("opens a Quest without leaving the page (FR-TODAY-03)", async () => {
    mockApi(today);
    renderWithApp(<TodayPage />);

    await userEvent.click(await screen.findByRole("button", { name: "Apply to Acme" }));

    expect(await screen.findByRole("dialog", { name: "JOB-1: Apply to Acme" })).toBeInTheDocument();
  });

  it("takes a Quest off the list at once when it's done, and celebrates (FR-TODAY-03, FR-BOARD-09)", async () => {
    const { moves, answer } = mockApi(today);
    renderWithApp(<TodayPage />);

    await move("JOB-1", /Urd/);

    expect(group("Overdue")).toHaveTextContent("Nothing overdue.");   // before the server has answered
    expect(screen.queryByText("Quest complete")).not.toBeInTheDocument();
    answer(200, { ...today, overdue: [] });
    expect(await screen.findByText("Quest complete")).toBeInTheDocument();
    expect(moves).toEqual([{ url: "/api/v1/quests/JOB1/move", body: { toStatus: "urd", aboveId: null, belowId: null }, version: '"101"' }]);
  });

  it("doesn't celebrate when the member has switched that off (FR-AUTH-06)", async () => {
    const { answer } = mockApi(today, { showQuestComplete: false });
    renderWithApp(<TodayPage />);

    await move("JOB-1", /Urd/);
    answer(200, { ...nothing, inProgress: today.inProgress });

    await waitFor(() => expect(group("Due today")).toHaveTextContent("Nothing due today."));   // the server's answer is in
    expect(screen.queryByText("Quest complete")).not.toBeInTheDocument();
  });

  it("keeps a due Quest that was only started, and drops one that was only here for being in progress", async () => {
    const { answer } = mockApi(today);
    renderWithApp(<TodayPage />);

    await move("JOB-1", /Verdandi/);
    expect(group("Overdue")).toHaveTextContent("Job search · Verdandi");
    answer(200, { ...today, overdue: [{ ...today.overdue[0]!, quest: { ...today.overdue[0]!.quest, status: "verdandi" } }] });
    expect(await screen.findByText("Moved to Verdandi")).toBeInTheDocument();

    await move("THES-2", /Skuld/);
    expect(group("In progress")).toHaveTextContent("Nothing else in progress.");
  });

  it("puts the Quest back and says why when the move is refused (NFR-DATA-03)", async () => {
    const { answer } = mockApi(today);
    renderWithApp(<TodayPage />);

    await move("JOB-1", /Urd/);
    expect(group("Overdue")).toHaveTextContent("Nothing overdue.");
    answer(412, today);

    expect(await screen.findByText("Changed somewhere else")).toBeInTheDocument();
    await waitFor(() => expect(group("Overdue")).toHaveTextContent("Apply to Acme"));
  });
});
