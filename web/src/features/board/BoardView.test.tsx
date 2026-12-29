import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Board } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { BoardView } from "./BoardView";

const board: Board = {
  saga: { id: "saga-1", key: "JOB", name: "Job search", color: "#8ec5e8", completedAt: null },
  columns: [
    {
      status: "skuld",
      quests: [
        { id: "q1", key: "JOB-1", title: "Fix resume", status: "skuld", priority: "high", dueDate: "2026-12-12", taskCount: 5, tasksDone: 2, dueState: "none", inColumnSince: null, noteCount: 0, version: "101" },
        { id: "q2", key: "JOB-2", title: "Email recruiter", status: "skuld", priority: "medium", dueDate: null, taskCount: 0, tasksDone: 0, dueState: "none", inColumnSince: null, noteCount: 0, version: "102" },
      ],
    },
    { status: "verdandi", quests: [] },
    { status: "urd", quests: [] },
  ],
};

// A fresh response per call: a Response body can only be read once.
const okResponse = async () =>
  new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });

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
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(okResponse);
    const user = userEvent.setup();
    renderWithApp(<BoardView board={board} sagaId="saga-1" onOpen={() => {}} />);

    await user.click(screen.getByRole("button", { name: "Move JOB-1 to…" }));
    await user.click(await screen.findByRole("menuitem", { name: /Urd · top/ }));

    const moveCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/quests/q1/move"));
    expect(moveCall).toBeDefined();
    expect(JSON.parse(String(moveCall![1]!.body))).toEqual({ toStatus: "urd", aboveId: null, belowId: null });
    expect(new Headers(moveCall![1]!.headers).get("If-Match")).toBe('"101"');   // the version on screen (§6.4)
    expect(within(screen.getByRole("region", { name: "Urd" })).getByText("Fix resume")).toBeInTheDocument();
  });

  it("celebrates a Quest reaching Urd and advances the Saga progress bar (FR-BOARD-08, 09)", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(okResponse);
    const user = userEvent.setup();
    renderWithApp(<BoardView board={board} sagaId="saga-1" onOpen={() => {}} />);

    const progress = screen.getByRole("progressbar", { name: "Saga progress" });
    expect(progress).toHaveAttribute("aria-valuetext", "0 of 2 Quests on the board done");

    await user.click(screen.getByRole("button", { name: "Move JOB-2 to…" }));
    await user.click(await screen.findByRole("menuitem", { name: /Urd · top/ }));

    // dnd-kit has its own screen-reader status region too, so find our banner by its text.
    const banner = (await screen.findByText("Quest complete")).closest("output")!;
    expect(banner).toHaveAttribute("aria-live", "polite");
    expect(within(banner).getByText("JOB-2 · Email recruiter")).toBeInTheDocument();
    expect(progress).toHaveAttribute("aria-valuetext", "1 of 2 Quests on the board done");
  });

  it("doesn't celebrate moves that aren't into Urd", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(okResponse);
    const user = userEvent.setup();
    renderWithApp(<BoardView board={board} sagaId="saga-1" onOpen={() => {}} />);

    await user.click(screen.getByRole("button", { name: "Move JOB-1 to…" }));
    await user.click(await screen.findByRole("menuitem", { name: /Verdandi · top/ }));

    expect(within(screen.getByRole("region", { name: "Verdandi" })).getByText("Fix resume")).toBeInTheDocument();
    expect(screen.queryByText("Quest complete")).not.toBeInTheDocument();
  });

  it("doesn't celebrate, or show progress, when the member has switched those off (FR-AUTH-06)", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      Response.json(String(input).endsWith("/auth/me") ? { timeZone: "UTC", showProgressBar: false, showQuestComplete: false } : {}));
    const user = userEvent.setup();
    renderWithApp(<BoardView board={board} sagaId="saga-1" onOpen={() => {}} />);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Move JOB-2 to…" }));
    await user.click(await screen.findByRole("menuitem", { name: /Urd · top/ }));

    expect(within(screen.getByRole("region", { name: "Urd" })).getByText("Email recruiter")).toBeInTheDocument();
    expect(screen.queryByText("Quest complete")).not.toBeInTheDocument();
  });

  it("undoes a move that another tab beat it to, and says the board changed (FR-BOARD-07)", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input).endsWith("/move")
        ? new Response(JSON.stringify({ title: "This Quest was changed somewhere else.", status: 412 }), {
            status: 412,
            headers: { "content-type": "application/problem+json" },
          })
        : okResponse(),
    );
    const user = userEvent.setup();
    renderWithApp(<BoardView board={board} sagaId="saga-1" onOpen={() => {}} />);

    await user.click(screen.getByRole("button", { name: "Move JOB-1 to…" }));
    await user.click(await screen.findByRole("menuitem", { name: /Urd · top/ }));

    expect(await screen.findByText("The board changed")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Skuld" })).getByText("Fix resume")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Urd" })).queryByText("Fix resume")).not.toBeInTheDocument();
  });

  it("sends a Quest to the top of the backlog from Move to… (FR-BACKLOG-04)", async () => {
    const moves: unknown[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/backlog")) {
        return Response.json({ saga: board.saga, quests: [{ ...board.columns[0]!.quests[1]!, id: "waiting", status: "backlog" }] });
      }
      if (url.endsWith("/move")) moves.push(JSON.parse(String(init?.body)));
      return okResponse();
    });
    const user = userEvent.setup();
    renderWithApp(<BoardView board={board} sagaId="saga-1" onOpen={() => {}} />);

    await user.click(screen.getByRole("button", { name: "Move JOB-1 to…" }));
    await user.click(await screen.findByRole("menuitem", { name: /Backlog · top/ }));

    await vi.waitFor(() => expect(moves).toEqual([{ toStatus: "backlog", aboveId: null, belowId: "waiting" }]));
    expect(screen.queryByRole("button", { name: "JOB-1: Fix resume" })).not.toBeInTheDocument();
    expect(await screen.findByText("Sent to the backlog")).toBeInTheDocument();
  });
});
