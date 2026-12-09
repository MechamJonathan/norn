import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Board } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { BoardView } from "./BoardView";

const board: Board = {
  saga: { id: "saga-1", key: "JOB", name: "Job search", color: "#8ec5e8" },
  columns: [
    {
      status: "skuld",
      quests: [
        { id: "q1", key: "JOB-1", title: "Fix resume", status: "skuld", priority: "high", dueDate: "2026-12-12" },
        { id: "q2", key: "JOB-2", title: "Email recruiter", status: "skuld", priority: "medium", dueDate: null },
      ],
    },
    { status: "verdandi", quests: [] },
    { status: "urd", quests: [] },
  ],
};

describe("BoardView", () => {
  it("shows the three Norn columns with their cards in order (FR-BOARD-01)", () => {
    renderWithApp(<BoardView board={board} sagaId="saga-1" onOpen={() => {}} />);

    const skuld = screen.getByRole("region", { name: "Skuld" });
    const cards = within(skuld).getAllByRole("button", { name: /^JOB-\d/ });
    expect(cards.map((c) => c.getAttribute("aria-label"))).toEqual(["JOB-1: Fix resume", "JOB-2: Email recruiter"]);
    expect(within(skuld).getByText("high")).toBeInTheDocument();          // priority as a word, not just colour
    expect(screen.getByRole("region", { name: "Verdandi" })).toHaveTextContent("Drop a Quest here");
    expect(screen.getByRole("region", { name: "Urd" })).toBeInTheDocument();
  });

  it("opens a Quest when its card is clicked", async () => {
    const onOpen = vi.fn();
    renderWithApp(<BoardView board={board} sagaId="saga-1" onOpen={onOpen} />);

    await userEvent.click(screen.getByRole("button", { name: "JOB-2: Email recruiter" }));

    expect(onOpen).toHaveBeenCalledWith("q2");
  });

  it("moves a card to the top of Urd from the Move to… menu (FR-BOARD-04)", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } }),
    );
    const user = userEvent.setup();
    renderWithApp(<BoardView board={board} sagaId="saga-1" onOpen={() => {}} />);

    await user.click(screen.getByRole("button", { name: "Move JOB-1 to…" }));
    await user.click(await screen.findByRole("menuitem", { name: /Urd · top/ }));

    const moveCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/quests/q1/move"));
    expect(moveCall).toBeDefined();
    expect(JSON.parse(String(moveCall![1]!.body))).toEqual({ toStatus: "urd", aboveId: null, belowId: null });
    expect(within(screen.getByRole("region", { name: "Urd" })).getByText("Fix resume")).toBeInTheDocument();
  });
});
