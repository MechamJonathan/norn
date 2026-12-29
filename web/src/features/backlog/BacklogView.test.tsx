import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Backlog, Board, BoardCard } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { BacklogView } from "./BacklogView";

const card = (id: string, n: number, title: string, status: BoardCard["status"] = "backlog"): BoardCard => ({
  id, key: `JOB-${n}`, title, status, priority: "medium", dueDate: null, taskCount: 0, tasksDone: 0, dueState: "none", inColumnSince: null, noteCount: 0, version: `${100 + n}`,
});

const saga = { id: "saga-1", key: "JOB", name: "Job search", color: "#8ec5e8", completedAt: null };
const backlog: Backlog = { saga, quests: [card("b1", 1, "Learn Rust"), card("b2", 2, "Write a blog post"), card("b3", 3, "Redo portfolio")] };
const board: Board = {
  saga,
  columns: [
    { status: "skuld", quests: [card("s1", 4, "Apply to Acme", "skuld"), card("s2", 5, "Email recruiter", "skuld")] },
    { status: "verdandi", quests: [] },
    { status: "urd", quests: [] },
  ],
};

/** Answers the board and backlog GETs and records every move. */
function mockApi() {
  const moves: { url: string; body: unknown }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/move")) {
      moves.push({ url, body: JSON.parse(String(init?.body)) });
      return Response.json({});
    }
    if (url.endsWith("/board")) return Response.json(board);
    if (url.endsWith("/backlog")) return Response.json(backlog);
    return new Response(null, { status: 204 });
  });
  return moves;
}

const titles = () =>
  within(screen.getByRole("region", { name: "Backlog" }))
    .getAllByRole("button", { name: /^JOB-\d/ })
    .map((b) => b.getAttribute("aria-label"));

describe("BacklogView", () => {
  it("lists the backlog in order, with a count (FR-BACKLOG-01)", () => {
    renderWithApp(<BacklogView backlog={backlog} sagaId="saga-1" onOpen={() => {}} />);

    expect(titles()).toEqual(["JOB-1: Learn Rust", "JOB-2: Write a blog post", "JOB-3: Redo portfolio"]);
    expect(screen.getByLabelText("3 Quests")).toBeInTheDocument();
  });

  it("reorders with Move to… and tells the server the new neighbours (FR-BACKLOG-02)", async () => {
    const moves = mockApi();
    const user = userEvent.setup();
    renderWithApp(<BacklogView backlog={backlog} sagaId="saga-1" onOpen={() => {}} />);

    await user.click(screen.getByRole("button", { name: "Move JOB-3 to…" }));
    await user.click(await screen.findByRole("menuitem", { name: /Backlog · top/ }));

    expect(titles()[0]).toBe("JOB-3: Redo portfolio");
    expect(moves).toEqual([{ url: "/api/v1/quests/b3/move", body: { toStatus: "backlog", aboveId: null, belowId: "b1" } }]);
  });

  it("commits a Quest to the bottom of a board column (FR-BACKLOG-03)", async () => {
    const moves = mockApi();
    const user = userEvent.setup();
    renderWithApp(<BacklogView backlog={backlog} sagaId="saga-1" onOpen={() => {}} />);

    await user.click(screen.getByRole("button", { name: "Move JOB-1 to…" }));
    await user.click(await screen.findByRole("menuitem", { name: /Skuld · bottom/ }));

    await vi.waitFor(() =>
      expect(moves).toEqual([{ url: "/api/v1/quests/b1/move", body: { toStatus: "skuld", aboveId: "s2", belowId: null } }]));
    expect(titles()).not.toContain("JOB-1: Learn Rust");
    expect(await screen.findByText("Moved to Skuld")).toBeInTheDocument();
  });
});
